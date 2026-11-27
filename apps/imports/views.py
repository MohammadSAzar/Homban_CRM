from django.core.exceptions import ValidationError as ModelValidationError
from django.utils.translation import gettext_lazy as _
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser, JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from .policies import visible_batches, get_batch
from .serializers import UploadInput, MappingInput, CommitInput, BatchSummary, BatchDetail, RowPreview
from .services import initialize_batch, confirm_mapping, commit_batch
from .limits import PAGE_SIZE


class ImportPagination(PageNumberPagination):
    page_size = PAGE_SIZE


class ImportViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, JSONParser]
    pagination_class = ImportPagination
    filter_backends = []
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        return visible_batches(self.request.user).defer("headers", "mapping")

    def get_serializer_class(self):
        return BatchSummary if self.action == "list" else BatchDetail

    def get_object(self):
        return get_batch(self.request.user, self.kwargs["pk"])

    def _execute(self, service, **kwargs):
        try:
            return service(actor=self.request.user, **kwargs)
        except ModelValidationError:
            raise ValidationError({"detail": _("اطلاعات ورودی معتبر نیست.")}) from None

    def create(self, request):
        if not request.content_type.startswith("multipart/form-data"):
            raise ValidationError({"file": _("بارگذاری مستقیم فایل لازم است.")})
        serializer = UploadInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        data["upload"] = data.pop("file")
        batch = self._execute(initialize_batch, **data)
        return Response(BatchDetail(batch).data, status=201)

    @action(detail=True, methods=["get"])
    def rows(self, request, pk=None):
        batch = self.get_object()
        page = self.paginate_queryset(batch.rows.order_by("number").defer("source_data"))
        return self.get_paginated_response(RowPreview(page, many=True).data)

    @action(detail=True, methods=["post"])
    def mapping(self, request, pk=None):
        self.get_object()
        serializer = MappingInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        batch = self._execute(confirm_mapping, batch_id=pk, **serializer.validated_data)
        return Response(BatchDetail(batch).data)

    @action(detail=True, methods=["post"])
    def commit(self, request, pk=None):
        self.get_object()
        serializer = CommitInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        batch = self._execute(commit_batch, batch_id=pk, **serializer.validated_data)
        return Response(BatchDetail(batch).data)
