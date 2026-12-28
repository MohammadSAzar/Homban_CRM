import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import type { CurrentUser } from '../auth/api';
import { canEditFile } from '../navigation';
import { fetchFileDetail, type FileDetail } from './api';
import { PropertyFileForm } from './PropertyFileForm';
import { useFileRequest } from './useFileRequest';

// FilesPage keys this screen by UUID and AuthBoundary keys it by session scope.
export function FileEditPage({ fileId, user }: { fileId: string; user: CurrentUser }) {
  const { visible, retry } = useFileRequest(fileId, fetchFileDetail);
  const [original, setOriginal] = useState<FileDetail | null>(null);
  const denied = visible?.kind === 'error' ? [401, 403, 404].includes(visible.status) :
    visible?.kind === 'ready' && !canEditFile(user, visible.data.assigned_to);
  useEffect(() => {
    if (denied) setOriginal(null);
    // Reauthorize on tab return without rebasing a pending edit onto someone else's changes.
    else if (visible?.kind === 'ready') setOriginal(current => current ?? visible.data);
  }, [visible, denied]);

  const back = <Link className="secondary-button" replace to="/files">بازگشت به فایل‌ها</Link>;
  if (denied) return <Navigate replace to="/files" state="fileUnavailable"/>;
  return <>
    {visible?.kind === 'error' ? <div className="panel files-message">
      <p role="alert">دریافت اطلاعات فایل انجام نشد.</p>
      <button type="button" className="secondary-button" onClick={retry}>تلاش دوباره</button>{back}
    </div> : (!visible || !original) && <p className="panel files-message" role="status">در حال دریافت اطلاعات فایل…</p>}
    {original && <PropertyFileForm user={user} file={original} authorized={visible?.kind === 'ready'}/>}
  </>;
}
