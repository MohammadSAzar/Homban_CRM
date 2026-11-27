from rest_framework.exceptions import NotFound
from django.utils.translation import gettext_lazy as _
from apps.staging.policies import review_actor
from apps.properties.policies import require_property_actor
from apps.customers.policies import require_customer_actor
from apps.organizations.authority import resolve_workspace_authority
from .models import ImportBatch


def import_actor(actor, entity_type=None):
    current = review_actor(actor)
    # Both current canonical creation domains share the same eligible roles.
    (require_customer_actor if entity_type == "customer" else require_property_actor)(current)
    return current


def batch_scope(current, rows=None):
    rows = ImportBatch.objects.all() if rows is None else rows
    rows = rows.filter(workspace_id=current.workspace_id)
    if current.workspace.workspace_mode == "personal":
        return rows
    authority = resolve_workspace_authority(current.workspace)
    if authority.status == "resolved" and authority.authority_user.pk == current.pk:
        return rows
    return rows.filter(created_by_id=current.pk)


def visible_batches(actor):
    return batch_scope(import_actor(actor)).order_by("-created_at", "pk")


def get_batch(actor, batch_id):
    row = visible_batches(actor).filter(pk=batch_id).first()
    if row is None:
        raise NotFound(_("بسته یافت نشد."))
    return row
