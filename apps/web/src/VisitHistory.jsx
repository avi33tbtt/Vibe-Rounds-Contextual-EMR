const PARTS = [['complaint', 'Complaint'], ['history', 'History'], ['examination', 'Examination'], ['plan', 'Plan']];

export default function VisitHistory({ visits, openId, onOpen }) {
  return (
    <div>
      <h4>Earlier visits</h4>
      {!visits.length && <p>No visits yet.</p>}
      <ul>
        {visits.map((v) => (
          <li key={v.id}>
            <details open={v.id !== openId && v === visits.find((x) => x.id !== openId)}>
              <summary>{new Date(v.start).toLocaleDateString('en-CA')} {v.signedVersion ? '· signed' : '· not signed'}{v.signedVersion > 1 && ', amended'} {v.id === openId && '(open)'}</summary>
              {PARTS.filter(([key]) => v[key]).map(([key, label]) => <p key={key}><strong>{label}:</strong> {v[key]}</p>)}
              {v.id !== openId && <button type="button" onClick={() => onOpen(v.id)}>Open</button>}
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
