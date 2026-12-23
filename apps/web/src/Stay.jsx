import MedicineChart from './MedicineChart.jsx';
import Discharge from './Discharge.jsx';
import FluidChart from './FluidChart.jsx';

export default function Stay({ admission, role, onDischarged }) {
  return (
    <section aria-label={`Chart of ${admission.name}`}>
      <MedicineChart admissionId={admission.id} canOrder={role === 'doctor'} />
      <FluidChart admissionId={admission.id} />
      {role === 'doctor' && <Discharge admissionId={admission.id} onDone={onDischarged} />}
    </section>
  );
}
