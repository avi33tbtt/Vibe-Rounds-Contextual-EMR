import { useState } from 'react';
import { api } from './api.js';

export default function ImagingReport({ path, patientId, order, canWrite, onDone }) {
  const { report } = order;
  const [files, setFiles] = useState(null);
  const [draft, setDraft] = useState('');
  const [attachmentId, setAttachmentId] = useState('');
  const [error, setError] = useState('');

  const run = async (work) => {
    setError('');
    try { await work(); await onDone(); } catch (e) { setError(e.message); }
  };
  const open = () => run(async () => {
    const found = (await api(`/patients/${patientId}/attachments`)).attachments.filter((f) => !f.removedAt);
    setDraft(report?.text || '');
    setAttachmentId(report?.fileId && !report.fileRemoved ? String(report.fileId) : '');
    setFiles(found);
  });
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      await api(`${path}/${order.id}/report`, { report: draft, attachmentId: attachmentId || undefined });
      setFiles(null);
    });
  };

  return (
    <div className="report">
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <p className="report-text">{report.text}</p>
          <p>
            {report.final ? `Verified by ${report.verifiedBy}` : <em>Draft by {report.writtenBy}, not final</em>}
            {report.fileId && (report.fileRemoved ? ' (attached file was removed)'
              : <> <a href={`/api/patients/${patientId}/attachments/${report.fileId}`} download>{report.fileName}</a></>)}
          </p>
        </>
      )}
      {canWrite && !report?.final && !files && <button type="button" onClick={open}>{report ? 'Edit report' : 'Write report'}</button>}
      {canWrite && report && !report.final && !files
        && <button type="button" onClick={() => run(() => api(`${path}/${order.id}/verify-report`, {}))}>Verify report</button>}
      {files && (
        <form onSubmit={save}>
          <label className="note">Report <textarea rows={5} maxLength={10000} value={draft} onChange={(e) => setDraft(e.target.value)} required /></label>
          <label>Attached file <select value={attachmentId} onChange={(e) => setAttachmentId(e.target.value)}>
            <option value="">none (upload under Documents first)</option>
            {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select></label>
          <button>Save report</button>
          <button type="button" onClick={() => setFiles(null)}>Close</button>
        </form>
      )}
    </div>
  );
}
