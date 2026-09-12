"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { DealerLocation, MapProfile } from "@/lib/dealer-map/contracts";
import styles from "./map.module.css";
type Review = { premiseAddress: string; addressChanged: boolean; profile: MapProfile | null; claims: { contact_name: string; business_role: string; claimant_email: string; note: string; created_at: string }[]; events: { recorded_at: string; note: string }[] };
export function ProfileReview({ location, onSaved }: { location: DealerLocation; onSaved: () => void }) {
  const [data,setData] = useState<Review | null>(null), [message,setMessage] = useState(""), [saving,setSaving] = useState(false);
  const [revision,setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/dealer-map/manage?${new URLSearchParams({id:location.id,license:location.licenseNumber,state:location.state})}`,{signal:controller.signal}).then(async r => {const d = await r.json();if (!r.ok) throw new Error(d.message);setData(d);}).catch(e => {if (!controller.signal.aborted) setMessage(e.message);});
    return () => controller.abort();
  },[location.id,location.licenseNumber,location.state,revision]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true);setMessage("");
    const form = new FormData(e.currentTarget);
    try {
      const response = await fetch("/api/dealer-map/manage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({licenseId:location.id,licenseNumber:location.licenseNumber,state:location.state,participation:form.get("participation"),latitude:form.get("latitude"),longitude:form.get("longitude"),precision:form.get("precision"),coordinateSource:form.get("coordinateSource"),coordinatesPublic:form.get("coordinatesPublic") === "on",confirmJoined:form.get("confirmJoined") === "on",note:form.get("note"),version:data?.profile?.version ?? 0})});
      const result = await response.json(); if (!response.ok) throw new Error(result.message);
      setMessage("Location review saved. The public map refreshes within one minute."); setRevision(n=>n+1);onSaved();
    } catch (e) {setMessage(e instanceof Error?e.message:"Could not save.");} finally {setSaving(false);}
  }
  return <section id="profile-review" className={styles.review}><div><p className={styles.eyebrow}>PRIVATE LOCATION REVIEW</p><h2>{location.name}</h2><p>Confirm participation for this location only. Record the source of any coordinates; use area precision for approximate locations.</p>{data && <p><strong>Registered premise:</strong> {data.premiseAddress}</p>}{data?.addressChanged && <p role="alert">The registered identity or address changed. Previous coordinates and participation are withheld until this location is reviewed again.</p>}<p role="status">{message}</p></div>{data ? <>
    <form key={data.profile?.version || 0} className={styles.reviewForm} onSubmit={save}>
      <label>Participation<select name="participation" defaultValue={location.participation}><option value="UNJOINED">Unjoined · grey</option><option value="JOINED">Joined · green</option><option value="PAUSED">Paused · amber</option></select></label>
      <label>Latitude<input name="latitude" inputMode="decimal" defaultValue={data.profile?.latitude_e6 != null ? data.profile.latitude_e6/1e6 : ""} /></label><label>Longitude<input name="longitude" inputMode="decimal" defaultValue={data.profile?.longitude_e6 != null ? data.profile.longitude_e6/1e6 : ""} /></label>
      <label>Precision<select name="precision" defaultValue={data.profile?.precision || "AREA"}><option value="AREA">Approximate area</option><option value="ADDRESS">Verified address</option></select></label>
      <label className={styles.wide}>Coordinate source<input name="coordinateSource" maxLength={500} defaultValue={data.profile?.coordinate_source || ""} placeholder="Source URL or documented coordinate verification" /></label>
      <label className={styles.check}><input name="coordinatesPublic" type="checkbox" defaultChecked={data.profile?.coordinates_public === 1} />These coordinates are approved for the public map.</label>
      <label className={styles.check}><input name="confirmJoined" type="checkbox" />I have verified that this specific location has completed onboarding.</label>
      <label className={styles.wide}>Review reason<textarea name="note" minLength={8} maxLength={1000} required placeholder="Verification reference, participation decision or reason for pausing" /></label>
      <button className={styles.primary} disabled={saving}>{saving ? "Saving…" : "Save location review"}</button>
    </form>
    <div className={styles.reviewHistory}><h3>Profile claims</h3>{data.claims.length ? data.claims.map(c=><article key={c.created_at+c.claimant_email}><strong>{c.contact_name} · {c.business_role}</strong><p>{c.claimant_email}</p><p>{c.note}</p><small>Request received {new Date(c.created_at).toLocaleDateString()} · verify independently before onboarding</small></article>) : <p>No claims submitted for this location.</p>}<h3>Review history</h3>{data.events.length ? data.events.map(e=><p key={e.recorded_at}><time>{new Date(e.recorded_at).toLocaleDateString()}</time> · {e.note}</p>) : <p>No location reviews yet.</p>}</div>
  </> : <p>Loading private review…</p>}</section>;
}
