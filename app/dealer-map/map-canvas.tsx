"use client";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import { PARTICIPATION, type DealerLocation } from "@/lib/dealer-map/contracts";
import { groupPins, groupSummary } from "@/lib/dealer-map/clusters";
import styles from "./map.module.css";
const CENTERS: Record<string, [number, number]> = { NV: [38.6,-116.8], AZ: [34.3,-111.7], CA: [37.2,-119.5], TX: [31,-99], GA: [32.7,-83.4], FL: [28,-82] };
export function MapCanvas({ locations, selectedId, onSelect, state, reset }: { locations: DealerLocation[]; selectedId: string | null; onSelect: (id: string) => void; state: string; reset: number }) {
  const root = useRef<HTMLDivElement>(null), map = useRef<Leaflet.Map | null>(null), group = useRef<Leaflet.LayerGroup | null>(null);
  const [ready, setReady] = useState(false), [error, setError] = useState("");
  const select = useRef(onSelect), lastFrame = useRef("");
  const pinsKey = JSON.stringify(locations.filter(l=>l.coordinates).map(l=>[l.id,l.coordinates?.latitude,l.coordinates?.longitude]).sort());
  const selected = locations.find(l=>l.id===selectedId);
  const selectedLatitude=selected?.coordinates?.latitude,selectedLongitude=selected?.coordinates?.longitude,selectedPrecision=selected?.coordinates?.precision;
  useEffect(() => { select.current = onSelect; }, [onSelect]);
  useEffect(() => {
    let disposed = false;
    void import("leaflet").then(L => {
      if (disposed || !root.current) return;
      map.current = L.map(root.current, { zoomControl: true, scrollWheelZoom: false }).setView([38.6,-116.8],6);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', referrerPolicy: "strict-origin-when-cross-origin" }).on("tileerror", () => setError("Background map unavailable. You can still use the location list.")).addTo(map.current);
      group.current = L.layerGroup().addTo(map.current);
      setReady(true);
    }).catch(() => setError("Map could not load. Use the location list to continue."));
    return () => { disposed = true; map.current?.remove(); map.current = null; group.current = null; };
  }, []);
  useEffect(() => {
    if (!ready || !map.current) return;
    const key=JSON.stringify([state,reset,pinsKey]);
    if(lastFrame.current===key)return;
    lastFrame.current=key;
    const pins=JSON.parse(pinsKey) as [string,number,number][];
    if(pins.length)map.current.fitBounds(pins.map(p=>[p[1],p[2]] as [number,number]),{padding:[60,75],maxZoom:13,animate:false});
    else map.current.setView(CENTERS[state] || CENTERS.NV,state==="TX"?5:6);
  }, [ready,state,reset,pinsKey]);
  useEffect(() => {
    if (!ready) return;
    let disposed = false;
    let cleanup=()=>{};
    void import("leaflet").then(L => {
      if (disposed || !group.current) return;
      const activeMap=map.current, layer=group.current;
      if(!activeMap)return;
      const draw=()=>{
        layer.clearLayers();
        for(const cluster of groupPins(locations,(lat,lng)=>activeMap.project([lat,lng],activeMap.getZoom()),selectedId)){
          const members=cluster.locations,location=members[0];
          if(members.length>1){
            const label=groupSummary(members),el=document.createElement("span");el.className=styles.cluster;el.textContent=String(members.length);
            const same=members.every(l=>l.participation===location.participation);
            el.style.backgroundColor=same?PARTICIPATION[location.participation].color:"#34495e";
            const bounds=L.latLngBounds(members.map(l=>[l.coordinates!.latitude,l.coordinates!.longitude] as [number,number]));
            const marker=L.marker(bounds.getCenter(),{icon:L.divIcon({html:el,className:"",iconSize:[42,42],iconAnchor:[21,21]}),title:label+". Select to explore.",alt:label,keyboard:true});
            const tip=document.createElement("span");tip.textContent=label;marker.bindTooltip(tip);
            marker.on("click",()=>{
              if(activeMap.getZoom()<18){activeMap.fitBounds(bounds,{padding:[65,80],maxZoom:Math.min(18,activeMap.getZoom()+2),animate:false});return;}
              const list=document.createElement("div");list.className=styles.clusterChoices;
              const title=document.createElement("strong");title.textContent="Dealers at this pin";list.append(title);
              for(const item of members){const button=document.createElement("button");button.type="button";button.textContent=`${item.name} · ${PARTICIPATION[item.participation].label}`;button.onclick=()=>{activeMap.closePopup();select.current(item.id);};list.append(button);}
              L.popup({maxHeight:230,maxWidth:300}).setLatLng(bounds.getCenter()).setContent(list).openOn(activeMap);
            });marker.addTo(layer);continue;
          }
          const status=PARTICIPATION[location.participation],el=document.createElement("span");el.className=styles.marker;el.style.backgroundColor=status.color;
          if(location.id===selectedId)el.style.outline="3px solid #dfad56";el.textContent=status.symbol;
          const marker=L.marker([location.coordinates!.latitude,location.coordinates!.longitude],{icon:L.divIcon({html:el,className:"",iconSize:[30,30],iconAnchor:[15,15]}),title:`${location.name} — ${status.label}${location.coordinates!.precision==="AREA"?" (approximate area)":""}`,alt:`${location.name}, ${status.label}`,zIndexOffset:location.id===selectedId?1000:0,keyboard:true});
          marker.on("click",()=>select.current(location.id));const tip=document.createElement("span");tip.textContent=`${location.name} · ${status.label}`;marker.bindTooltip(tip).addTo(layer);
        }
      };
      draw();activeMap.on("zoomend",draw);cleanup=()=>activeMap.off("zoomend",draw);
    });
    return () => { disposed = true; cleanup(); };
  }, [locations,selectedId,ready]);
  useEffect(() => {
    if(ready && selectedLatitude!==undefined && selectedLongitude!==undefined && map.current)map.current.setView([selectedLatitude,selectedLongitude],selectedPrecision==="AREA"?10:14,{animate:false});
  }, [selectedId,selectedLatitude,selectedLongitude,selectedPrecision,ready]);
  return <><div ref={root} className={styles.canvas} role="region" aria-label="Interactive dealer map. Use arrow keys to pan and plus or minus to zoom." />{!ready && !error && <div className={styles.mapNotice}>Loading map…</div>}{error && <div className={styles.mapNotice} role="status">{error}</div>}</>;
}
