"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import type { RouteSummary } from "@/lib/types/trip";

export interface MapMarkerPoint {
  id: string;
  label: string;
  lat: number;
  lon: number;
  order?: number;
}

export function LeafletMap({
  markers,
  route,
}: {
  markers: MapMarkerPoint[];
  route: RouteSummary | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Clear previous markers and polylines without recreating the map instance.
    map.eachLayer((layer) => {
      if (layer instanceof L.Marker || layer instanceof L.Polyline) {
        map.removeLayer(layer);
      }
    });

    const boundsCoords: [number, number][] = [];

    markers.forEach((m, idx) => {
      const badge = m.order ?? idx + 1;
      const icon = L.divIcon({
        className: "roam-map-pin",
        html: `<div style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:9999px;background:#0d9488;color:#fff;font-size:12px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${badge}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      const marker = L.marker([m.lat, m.lon], { icon }).addTo(map);
      // Use bindPopup with textContent via DOM node to prevent any XSS.
      const popupEl = document.createElement("div");
      popupEl.textContent = m.label;
      marker.bindPopup(popupEl);

      boundsCoords.push([m.lat, m.lon]);
    });

    if (route?.geometry && route.geometry.length >= 2) {
      L.polyline(route.geometry, {
        color: "#0d9488",
        weight: 4,
        opacity: 0.85,
        dashArray: route.source === "haversine_estimate" ? "6, 8" : undefined,
      }).addTo(map);
    }

    if (boundsCoords.length === 1) {
      map.setView(boundsCoords[0], 13);
    } else if (boundsCoords.length > 1) {
      map.fitBounds(L.latLngBounds(boundsCoords), { padding: [32, 32], maxZoom: 14 });
    }
  }, [markers, route]);

  return (
    <div
      ref={containerRef}
      className="h-[340px] w-full rounded-2xl border border-slate-200 dark:border-slate-800"
      aria-label="Interactive trip map"
    />
  );
}
