import { jsPDF } from "jspdf";
import { collectMapMarkers } from "@/components/dashboard/MapPanel";
import type { TripState } from "@/lib/types/trip";

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const CONTENT_W = PAGE_W - MARGIN * 2;

const CATEGORY_RGB: Record<string, [number, number, number]> = {
  transport: [56, 189, 248],
  stay: [129, 140, 248],
  food: [251, 191, 36],
  activities: [13, 148, 136],
  buffer: [148, 163, 184],
};

function formatInrAscii(amount: number): string {
  // jsPDF's built-in Helvetica font does not include the ₹ glyph; use "INR " cleanly.
  return `INR ${amount.toLocaleString("en-IN")}`;
}

function drawVectorMapBox(doc: jsPDF, trip: TripState, startY: number): number {
  const markers = collectMapMarkers(trip);
  const boxH = 58;

  doc.setFillColor(244, 249, 249);
  doc.setDrawColor(214, 228, 228);
  doc.roundedRect(MARGIN, startY, CONTENT_W, boxH, 3, 3, "FD");

  // Subtle coordinate grid lines
  doc.setDrawColor(229, 238, 238);
  doc.setLineWidth(0.2);
  for (let gx = MARGIN + 22; gx < MARGIN + CONTENT_W; gx += 22) {
    doc.line(gx, startY + 2, gx, startY + boxH - 2);
  }
  for (let gy = startY + 14; gy < startY + boxH; gy += 14) {
    doc.line(MARGIN + 2, gy, MARGIN + CONTENT_W - 2, gy);
  }

  // Header strip inside map box
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(15, 118, 110);
  const routeLabel = trip.route
    ? `ROUTE MAP  ·  ${trip.route.totalDistanceKm} km  ·  ~${Math.round(trip.route.totalDurationMinutes)} min (${trip.route.source === "osrm" ? "OSRM" : "Haversine est."})`
    : `ROUTE MAP  ·  ${markers.length} verified pin${markers.length === 1 ? "" : "s"}`;
  doc.text(routeLabel, MARGIN + 5, startY + 6.5);

  if (markers.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text("No map coordinates available for this trip yet.", MARGIN + 5, startY + 30);
    return startY + boxH + 6;
  }

  const allPoints: Array<{ lat: number; lon: number }> = [
    ...markers.map((m) => ({ lat: m.lat, lon: m.lon })),
    ...(trip.route?.geometry?.map(([lat, lon]) => ({ lat, lon })) ?? []),
  ];

  const lats = allPoints.map((p) => p.lat);
  const lons = allPoints.map((p) => p.lon);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const latSpan = Math.max(0.01, maxLat - minLat);
  const lonSpan = Math.max(0.01, maxLon - minLon);

  const plotX = MARGIN + 12;
  const plotY = startY + 13;
  const plotW = CONTENT_W - 24;
  const plotH = boxH - 22;

  const project = (lat: number, lon: number): [number, number] => {
    const x = plotX + ((lon - minLon) / lonSpan) * plotW;
    const y = plotY + plotH - ((lat - minLat) / latSpan) * plotH;
    return [x, y];
  };

  // Draw route polyline
  const linePts =
    trip.route?.geometry && trip.route.geometry.length >= 2
      ? trip.route.geometry.map(([lat, lon]) => project(lat, lon))
      : markers.map((m) => project(m.lat, m.lon));

  if (linePts.length >= 2) {
    doc.setDrawColor(13, 148, 136);
    doc.setLineWidth(0.9);
    for (let i = 0; i < linePts.length - 1; i++) {
      doc.line(linePts[i][0], linePts[i][1], linePts[i + 1][0], linePts[i + 1][1]);
    }
  }

  // Draw numbered markers
  markers.slice(0, 12).forEach((m, idx) => {
    const [px, py] = project(m.lat, m.lon);
    doc.setFillColor(13, 148, 136);
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.5);
    doc.circle(px, py, 2.8, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(255, 255, 255);
    const badge = String(m.order ?? idx + 1);
    doc.text(badge, px, py + 1, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(30, 41, 59);
    const shortName = m.label.replace(/^(Origin|Destination|Day \d+ · ):?\s*/i, "").slice(0, 18);
    doc.text(shortName, Math.min(MARGIN + CONTENT_W - 24, px + 4), py + 1);
  });

  return startY + boxH + 7;
}

export function buildTripPdfDocument(trip: TripState): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > PAGE_H - 18) {
      doc.addPage();
      y = 18;
    }
  };

  // Top hero banner
  doc.setFillColor(232, 243, 243);
  doc.rect(0, 0, PAGE_W, 42, "F");
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 0, PAGE_W, 2.5, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 118, 110);
  doc.text("ROAM  ·  TRAVEL DOSSIER", MARGIN, 13);

  const headline =
    trip.origin && trip.destination
      ? `${trip.origin.name} to ${trip.destination.name}`
      : trip.title || (trip.destination ? `Trip to ${trip.destination.name}` : "Your Roam Trip");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.setTextColor(15, 23, 42);
  doc.text(headline.slice(0, 52), MARGIN, 24);

  const metaParts = [
    trip.durationDays ? `${trip.durationDays} day${trip.durationDays > 1 ? "s" : ""}` : null,
    trip.travellers
      ? `${trip.travellers.count} traveller${trip.travellers.count > 1 ? "s" : ""}`
      : "1 traveller",
    trip.transport ? `Transport: ${trip.transport}` : null,
    trip.budgetPerPerson !== null ? `Target: ${formatInrAscii(trip.budgetPerPerson)}/person` : null,
  ].filter(Boolean);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(metaParts.join("   ·   "), MARGIN, 33);

  y = 50;

  // Vector Map + Route section
  y = drawVectorMapBox(doc, trip, y);

  // Budget Breakdown section
  if (trip.budgetBreakdown) {
    ensureSpace(58);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text("Budget Breakdown", MARGIN, y);
    y += 5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Per Person: ${formatInrAscii(trip.budgetBreakdown.totalPerPerson)}   ·   Group Total: ${formatInrAscii(trip.budgetBreakdown.totalGroup)}`,
      MARGIN,
      y + 1,
    );
    y += 6;

    // Stacked proportional bar
    const total = Math.max(1, trip.budgetBreakdown.totalPerPerson);
    let barX = MARGIN;
    for (const item of trip.budgetBreakdown.items) {
      const w = Math.max(2, (item.perPerson / total) * CONTENT_W);
      const [r, g, b] = CATEGORY_RGB[item.category] ?? [148, 163, 184];
      doc.setFillColor(r, g, b);
      doc.rect(barX, y, w, 3.2, "F");
      barX += w;
    }
    y += 8;

    for (const item of trip.budgetBreakdown.items) {
      ensureSpace(6);
      const [r, g, b] = CATEGORY_RGB[item.category] ?? [148, 163, 184];
      doc.setFillColor(r, g, b);
      doc.circle(MARGIN + 2, y - 1, 1.3, "F");

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(51, 65, 85);
      doc.text(item.label, MARGIN + 6, y);

      const pct = Math.round((item.perPerson / total) * 100);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(`${formatInrAscii(item.perPerson)} (${pct}%)`, MARGIN + CONTENT_W, y, {
        align: "right",
      });
      y += 5.5;
    }

    if (trip.budgetBreakdown.withinBudget !== null) {
      y += 1.5;
      const within = trip.budgetBreakdown.withinBudget;
      doc.setFillColor(within ? 236 : 254, within ? 253 : 242, within ? 245 : 242);
      doc.roundedRect(MARGIN, y, CONTENT_W, 8, 2, 2, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(within ? 6 : 153, within ? 95 : 27, within ? 70 : 27);
      const statusText = within
        ? `Within target budget (${formatInrAscii(trip.budgetBreakdown.remainingPerPerson ?? 0)} remaining per person)`
        : `Over target budget by ${formatInrAscii(Math.abs(trip.budgetBreakdown.remainingPerPerson ?? 0))} per person`;
      doc.text(statusText, MARGIN + 4, y + 5.2);
      y += 13;
    } else {
      y += 4;
    }
  }

  // Itinerary section
  ensureSpace(20);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text("Day-by-Day Itinerary", MARGIN, y);
  y += 6;

  if (trip.itinerary.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text("No itinerary stops scheduled yet.", MARGIN, y);
    y += 8;
  } else {
    for (const day of trip.itinerary) {
      ensureSpace(16);
      const normalized = day.title.trim();
      const dayHeading =
        normalized.toLowerCase().startsWith(`day ${day.day}`)
          ? normalized
          : `Day ${day.day} · ${normalized}`;

      doc.setFillColor(241, 245, 249);
      doc.roundedRect(MARGIN, y, CONTENT_W, 7.5, 1.5, 1.5, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(dayHeading, MARGIN + 3, y + 5);
      y += 11;

      for (const [idx, stop] of day.stops.entries()) {
        const descLines = stop.description
          ? (doc.splitTextToSize(stop.description, CONTENT_W - 14) as string[])
          : [];
        ensureSpace(13 + descLines.length * 4.2);

        doc.setFillColor(13, 148, 136);
        doc.circle(MARGIN + 3, y - 1, 2.7, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.5);
        doc.setTextColor(255, 255, 255);
        doc.text(String(idx + 1), MARGIN + 3, y + 0.2, { align: "center" });

        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(15, 23, 42);
        doc.text(stop.name, MARGIN + 9, y);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        const stopMeta = [
          stop.timeSlot || `${stop.durationMinutes} min`,
          stop.category,
          stop.estimatedCostPerPerson > 0 ? formatInrAscii(stop.estimatedCostPerPerson) : "Free",
          stop.source === "verified" ? "Verified" : "Estimate",
        ].join("  ·  ");
        doc.text(stopMeta, MARGIN + 9, y + 4.5);
        y += 8.5;

        if (descLines.length > 0) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8.5);
          doc.setTextColor(71, 85, 105);
          doc.text(descLines, MARGIN + 9, y);
          y += descLines.length * 4.2;
        }
        y += 3;
      }
      y += 2;
    }
  }

  // Page footers
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(MARGIN, PAGE_H - 12, PAGE_W - MARGIN, PAGE_H - 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text("Generated by Roam · Verified places & deterministic INR math", MARGIN, PAGE_H - 7.5);
    doc.text(`Page ${p} of ${pageCount}`, PAGE_W - MARGIN, PAGE_H - 7.5, { align: "right" });
  }

  return doc;
}

export function downloadTripPdf(trip: TripState): void {
  const doc = buildTripPdfDocument(trip);
  const slug = (trip.destination?.name || trip.title || "roam-trip")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  doc.save(`${slug || "roam-trip"}.pdf`);
}
