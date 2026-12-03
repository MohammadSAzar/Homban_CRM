"""Current-state reviewer decision audit, not merging or canonical authorization."""
from django.core.exceptions import ValidationError as ModelValidationError
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from apps.properties.policies import visible_files
from apps.customers.policies import visible_customers
from apps.customers.models import CustomerRegionPreference
from .models import StagedRecord
from .services import _context, _record
from .policies import review_actor


def visible_target_queryset(*, actor, entity_type):
    """Shared canonical scope for individual targets and bounded identity projections."""
    try:
        if entity_type == "property_file":
            rows = visible_files(actor).filter(region__workspace_id=actor.workspace_id)
        elif entity_type == "customer":
            rows = visible_customers(actor)
            invalid_preferences = CustomerRegionPreference.objects.exclude(
                region__workspace_id=actor.workspace_id,
                region__city__workspace_id=actor.workspace_id,
            )
            rows = rows.exclude(pk__in=invalid_preferences.values("customer_id"))
        else:
            raise NotFound(_("رکورد یافت نشد."))
    except PermissionDenied:
        raise NotFound(_("رکورد یافت نشد.")) from None
    return rows.filter(workspace_id=actor.workspace_id, assigned_to__workspace_id=actor.workspace_id)


def visible_target(*, actor, entity_type, target_id, lock=False):
    """Unavailable, wrong-entity, foreign and hidden targets are indistinguishable."""
    rows = visible_target_queryset(actor=actor, entity_type=entity_type).filter(pk=target_id)
    if lock:
        # Lock only canonical target rows, not visibility joins or user scope rows.
        ids = rows.values("pk")
        rows = rows.model.objects.filter(pk__in=ids, workspace_id=actor.workspace_id).select_for_update()
    target = rows.first()
    if target is None:
        raise NotFound(_("رکورد یافت نشد."))
    if entity_type == "customer" and target.region_preferences.exclude(
        region__workspace_id=actor.workspace_id, region__city__workspace_id=actor.workspace_id,
    ).exists():
        raise NotFound(_("رکورد یافت نشد."))
    return target


def visible_converted_targets(rows, actor):
    """Resolve only this response's target IDs; never cache across requests."""
    if actor is None:
        return set()
    try:
        current = review_actor(actor)
    except PermissionDenied:
        return set()
    visible = set()
    for entity_type, field in (("property_file", "converted_property_file_id"),
                               ("customer", "converted_customer_id")):
        ids = {getattr(row, field) for row in rows
               if row.workspace_id == current.workspace_id and row.entity_type == entity_type
               and getattr(row, field) is not None}
        if not ids:
            continue
        try:
            targets = visible_target_queryset(actor=current, entity_type=entity_type)
            visible.update((current.workspace_id, entity_type, pk)
                           for pk in targets.filter(pk__in=ids).values_list("pk", flat=True))
        except (PermissionDenied, NotFound):
            continue
    return visible


def resolution_data(row, actor):
    target = None
    target_id = row.resolved_property_file_id or row.resolved_customer_id
    if target_id is not None and actor is not None:
        try:
            current = review_actor(actor)
            canonical = visible_target(actor=current, entity_type=row.entity_type, target_id=target_id)
            target = {"entity_type": row.entity_type, "id": str(canonical.pk), "code": canonical.code}
        except (PermissionDenied, NotFound):
            pass  # Stored audit remains, but current visibility still governs target identity.
    reviewer = row.duplicate_resolved_by
    return {"state": row.duplicate_resolution, "target": target,
            "resolved_at": row.duplicate_resolved_at.isoformat() if row.duplicate_resolved_at else None,
            "resolved_by": {"id": str(reviewer.pk), "display_name": reviewer.get_full_name() or reviewer.username}
            if reviewer is not None and reviewer.workspace_id == row.workspace_id else None}


def _decision(*, record_id, actor, state, target_id=None):
    if actor is None:
        raise PermissionDenied(_("تصمیم نیازمند کاربر فعال است."))
    workspace, current = _context(workspace_id=None, actor=actor)
    current.workspace = workspace
    try:
        row = _record(record_id=record_id, workspace_id=None, actor=current)
    except ModelValidationError as error:
        raise ValidationError({"status": _("رکورد نهایی قابل تغییر نیست.")}) from error
    target = None
    if state == "use_existing":
        target = visible_target(actor=current, entity_type=row.entity_type, target_id=target_id, lock=True)
    old_id = row.resolved_property_file_id or row.resolved_customer_id
    if (row.duplicate_resolution == state and old_id == (target.pk if target else None)
            and (state == "unresolved" or row.duplicate_resolved_by_id == current.pk)):
        return row
    row.duplicate_resolution = state
    row.resolved_property_file = target if target and row.entity_type == "property_file" else None
    row.resolved_customer = target if target and row.entity_type == "customer" else None
    row.duplicate_resolved_by = None if state == "unresolved" else current
    row.duplicate_resolved_at = None if state == "unresolved" else timezone.now()
    row.save()
    return row


@transaction.atomic
def resolve_duplicate_as_create_new(*, record_id, actor):
    return _decision(record_id=record_id, actor=actor, state="create_new")


@transaction.atomic
def resolve_duplicate_as_existing(*, record_id, actor, target_id):
    return _decision(record_id=record_id, actor=actor, state="use_existing", target_id=target_id)


@transaction.atomic
def clear_duplicate_resolution(*, record_id, actor):
    return _decision(record_id=record_id, actor=actor, state="unresolved")
