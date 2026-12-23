import MedicineChart from './MedicineChart.jsx';
import FluidChart from './FluidChart.jsx';

export default function Stay({ admission, role }) {
  return (
    <section aria-label={`Chart of ${admission.name}`}>
      <MedicineChart admissionId={admission.id} canOrder={role === 'doctor'} />
      <FluidChart admissionId={admission.id} />
    </section>
  );
}
