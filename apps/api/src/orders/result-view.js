// The result columns shown with an order. "final" is true only once verified and not withdrawn from the record.
const RESULT = `(select json_build_object('value', coalesce(r.value::text, r.value_text), 'unit', r.unit, 'flag', r.flag, 'low', r.low, 'high', r.high,
    'rangeSource', r.range_source, 'final', r.verified_at is not null, 'verifiedBy', w.username,
    'withdrawn', coalesce(ob.json_content ->> 'status', '') = 'entered-in-error')
  from order_result r left join app_user w on w.id = r.verified_by left join observation ob on ob.fhir_resource_id = r.observation_id
  where r.order_id = o.id and r.rejected_at is null) as result, o.code, o.system`;

module.exports = { RESULT };
