import { useEffect, useState } from "react";
import { fetchGhnAreas } from "../services/api.js";

function AreaSelect({province, label, value, onChange}) {
  const [areas,setAreas] = useState([]);
  const [error,setError] = useState("");
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setAreas([]);
    setError("");
    fetchGhnAreas(province, controller.signal).then(rows => {
      if (!controller.signal.aborted) setAreas(rows);
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [province,retry]);
  return <div className="p7-field">
    <label>{label}<select value={value || ""} onChange={e => onChange(Number(e.target.value))}>
      <option value="">Chọn {label.toLowerCase()}</option>
      {areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}
    </select></label>
    {error && <p role="alert">{error} <button type="button" onClick={() => setRetry(n=>n+1)}>Tải lại</button></p>}
  </div>;
}

export function GhnAddress({destination,onChange}) {
  return <div className="p7-field-grid">
    <AreaSelect province={0} label="Tỉnh/thành phố" value={destination.provinceId}
      onChange={provinceId => onChange({provinceId,wardId:0})}/>
    {destination.provinceId > 0 && <AreaSelect key={destination.provinceId} province={destination.provinceId}
      label="Phường/xã" value={destination.wardId} onChange={wardId => onChange({...destination,wardId})}/>}
  </div>;
}
