import { chromium } from "playwright";
import { createBuildingModel, footprintFromPoints } from "../data/config";
import { buildAutoRooms } from "../geometry/layout";
import { buildStructuralGraph } from "../structural";
import { synthesizeMep } from "../mep";
import { buildEngineeringAnalysis } from "../mep/engineeringAnalysis";
import { buildDedSheets } from "./dedCadSheets";
import { renderSheetSvg } from "./svgRenderer";

export interface LayoutMeasurement {
  model: string;
  sheet: string;
  paper: "A3" | "A4";
  scale: string;
  textOverlapPairs: number;
  outOfPaper: number;
  textOverTitleBlock: number;
  textBelowMinimumMm: number;
  textCount: number;
  geometryCount: number;
  outOfPaperDetails: string[];
  overlapDetails: string[];
}

const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const polygonArea = (points: readonly { x: number; y: number }[]) => Math.abs(points.reduce((sum, point, index) => { const next = points[(index + 1) % points.length]; return sum + point.x * next.y - next.x * point.y; }, 0)) / 2;

function makeInput(name: string, points: { x: number; y: number }[], floors: number) {
  const base = createBuildingModel({ id: name, name, floors, area: polygonArea(points) * floors, foundation: floors > 1 ? "footplat" : "batu_kali" });
  const levels = base.levels.map((level) => ({ ...level, footprint: footprintFromPoints(points) }));
  const model = { ...base, levels, rooms: buildAutoRooms({ ...base, levels }) };
  const structural = buildStructuralGraph(model);
  const mep = synthesizeMep({ rooms: model.rooms, levels, walls: model.walls ?? [], openings: model.openings ?? [], footprint: points });
  const analysis = buildEngineeringAnalysis({ rooms: model.rooms, levels, walls: model.walls ?? [], openings: model.openings ?? [], roadBearingDeg: model.roadDirection });
  return { model: { ...model, mep }, structural, mep, analysis };
}

export async function measureDedLayouts(): Promise<LayoutMeasurement[]> {
  const cases = [
    { name: "rumah-1-lantai", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }], floors: 1 },
    { name: "rumah-2-lantai", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }], floors: 2 },
    { name: "rumah-L", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4 }, { x: 5, y: 4 }, { x: 5, y: 9 }, { x: 0, y: 9 }], floors: 1 },
  ];
  const browser = await chromium.launch({ headless: true, executablePath: chromePath, args: ["--no-sandbox"] });
  const results: LayoutMeasurement[] = [];
  try {
    for (const testCase of cases) {
      const input = makeInput(testCase.name, testCase.points, testCase.floors);
      const sheets = buildDedSheets(input);
      for (const sheet of sheets) {
        for (const paper of ["A3", "A4"] as const) {
          const svg = renderSheetSvg(sheet, { paper, theme: "mono" });
          const page = await browser.newPage({ viewport: { width: paper === "A3" ? 1600 : 1120, height: paper === "A3" ? 1130 : 800 } });
          await page.setContent(svg);
          const measurement = await page.evaluate(`(() => {
            const root = document.querySelector("svg");
            if (!root) throw new Error("SVG root missing");
            const viewBox = root.getAttribute("viewBox");
            if (!viewBox) throw new Error("SVG viewBox missing");
            const width = Number(viewBox.split(" ")[2]);
            const height = Number(viewBox.split(" ")[3]);
            const rect = (element) => { const box = element.getBoundingClientRect(); const rootBox = root.getBoundingClientRect(); return { left: (box.left - rootBox.left) * width / rootBox.width, top: (box.top - rootBox.top) * height / rootBox.height, right: (box.right - rootBox.left) * width / rootBox.width, bottom: (box.bottom - rootBox.top) * height / rootBox.height }; };
            const texts = [...document.querySelectorAll("text")].map((element) => ({ box: rect(element), layer: element.getAttribute("data-layer"), sizeMm: Number(element.getAttribute("data-paper-height-mm") ?? 0), elementText: element.textContent ?? "" }));
            const geometry = [...document.querySelectorAll("g line,g polyline,g circle,g path,g polygon")].map((element) => ({ box: rect(element), layer: element.getAttribute("data-layer"), tag: element.tagName }));
            const intersects = (a, b) => a.left + 0.05 < b.right && a.right - 0.05 > b.left && a.top + 0.05 < b.bottom && a.bottom - 0.05 > b.top;
            let overlap = 0;
            const overlapDetails = [];
            for (let i = 0; i < texts.length; i += 1) for (let j = i + 1; j < texts.length; j += 1) if (intersects(texts[i].box, texts[j].box)) { overlap += 1; overlapDetails.push(texts[i].elementText + " <> " + texts[j].elementText); }
            const outOfPaperItems = [...texts.map((item) => ({ box: item.box, label: item.layer ?? "text" })), ...geometry.map((item) => ({ box: item.box, label: item.tag + ":" + (item.layer ?? "") }))].filter((item) => item.box.left < -0.01 || item.box.top < -0.01 || item.box.right > width + 0.01 || item.box.bottom > height + 0.01);
            const outOfPaper = outOfPaperItems.length;
            const title = { left: 0, top: 0, right: width, bottom: 35 };
            return { overlap, overlapDetails, outOfPaper, outDetails: outOfPaperItems.map((item) => item.label + ":" + JSON.stringify(item.box)), overTitle: texts.filter((item) => item.layer !== "TITLEBLOCK" && intersects(item.box, title)).length, belowMinimum: texts.filter((item) => item.sizeMm > 0 && item.sizeMm < 1.8).length, textCount: texts.length, geometryCount: geometry.length };
          })()`) as { overlap: number; overlapDetails: string[]; outOfPaper: number; outDetails: string[]; overTitle: number; belowMinimum: number; textCount: number; geometryCount: number };
          results.push({ model: testCase.name, sheet: sheet.id, paper, scale: svg.match(/data-scale="([^"]+)/)?.[1] ?? "unknown", textOverlapPairs: measurement.overlap, outOfPaper: measurement.outOfPaper, textOverTitleBlock: measurement.overTitle, textBelowMinimumMm: measurement.belowMinimum, textCount: measurement.textCount, geometryCount: measurement.geometryCount, outOfPaperDetails: measurement.outDetails, overlapDetails: measurement.overlapDetails });
          await page.close();
        }
      }
    }
  } finally { await browser.close(); }
  return results;
}

if (process.argv[1]?.endsWith("ded-layout-measure.ts")) measureDedLayouts().then((results) => console.log(JSON.stringify(results, null, 2)));
