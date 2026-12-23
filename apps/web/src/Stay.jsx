import FluidChart from './FluidChart.jsx';

export default function Stay({ admission }) {
  return (
    <section aria-label={`Chart of ${admission.name}`}>
      <FluidChart admissionId={admission.id} />
    </section>
  );
}
