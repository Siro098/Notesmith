import { CropRect, StudyCard } from '../types';
import { loadPdfDocument } from './pdfService';
import { buildAutoSectionCards, createNewStudyCard } from './srs';

export interface DetectedStaffBand {
  coreTop: number;
  coreBottom: number;
  cropTopNorm: number;
  cropBottomNorm: number;
}

/**
 * Pure grayscale pixel analyzer that detects 5-line music staves (Notenzeilen)
 * using horizontal wire continuity + a 16-strip 5-line comb filter.
 * Works on both crisp vector PDFs and slightly skewed/noisy scanned marching-band sheets,
 * while ignoring title headers, cover pages, and multi-line lyric/text blocks.
 */
export function detectStavesFromGrayscale(
  gray: Uint8Array,
  width: number,
  height: number
): DetectedStaffBand[] {
  if (width < 120 || height < 120) return [];

  const sampleStep = Math.max(1, Math.floor((width * height) / 4000));
  const samples: number[] = [];
  for (let i = 0; i < gray.length; i += sampleStep) {
    samples.push(gray[i]);
  }
  samples.sort((a, b) => a - b);
  const paperBrightness = Math.max(
    160,
    samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.85))]
  );
  const inkThresh = paperBrightness - 18;

  const numStrips = 16;
  const xStartAll = Math.round(width * 0.08);
  const xEndAll = Math.round(width * 0.92);
  const stripWidth = Math.max(16, Math.floor((xEndAll - xStartAll) / numStrips));

  const rawDark: Float32Array[] = [];
  const wireCov: Float32Array[] = [];

  for (let s = 0; s < numStrips; s++) {
    const sx0 = xStartAll + s * stripWidth;
    const sx1 = Math.min(width, sx0 + stripWidth);
    const sw = Math.max(1, sx1 - sx0);
    const darkArr = new Float32Array(height);
    const covArr = new Float32Array(height);

    for (let y = 0; y < height; y++) {
      let darkSum = 0;
      let covCount = 0;
      const yPrev = y > 0 ? (y - 1) * width : y * width;
      const yCurr = y * width;
      const yNext = y + 1 < height ? (y + 1) * width : y * width;

      for (let x = sx0; x < sx1; x++) {
        const g = gray[yCurr + x];
        if (g < paperBrightness - 12) {
          darkSum += (paperBrightness - g) / paperBrightness;
        }
        if (
          gray[yPrev + x] < inkThresh ||
          g < inkThresh ||
          gray[yNext + x] < inkThresh
        ) {
          covCount++;
        }
      }
      darkArr[y] = darkSum / sw;
      covArr[y] = covCount / sw;
    }
    rawDark.push(darkArr);
    wireCov.push(covArr);
  }

  const minSpan = Math.max(16, Math.round(height * 0.014));
  const maxSpan = Math.min(130, Math.round(height * 0.14));

  interface StripHit {
    strip: number;
    y0: number;
    span: number;
    score: number;
  }

  const rawHits: StripHit[] = [];
  const spanHistogram = new Float32Array(maxSpan + 1);

  for (let s = 0; s < numStrips; s++) {
    const dark = rawDark[s];
    const cov = wireCov[s];

    for (let y0 = 4; y0 < height - minSpan - 4; y0++) {
      if (cov[y0] < 0.68) continue;

      let bestSpan = -1;
      let bestScore = 0;
      const upperSpan = Math.min(maxSpan, height - 4 - y0);

      for (let span = minSpan; span <= upperSpan; span++) {
        const l1 = y0 + Math.round(span * 0.25);
        const l2 = y0 + Math.round(span * 0.5);
        const l3 = y0 + Math.round(span * 0.75);
        const l4 = y0 + span;

        const minCov = Math.min(cov[y0], cov[l1], cov[l2], cov[l3], cov[l4]);
        if (minCov < 0.68) continue;

        const m0 = y0 + Math.round(span * 0.125);
        const m1 = y0 + Math.round(span * 0.375);
        const m2 = y0 + Math.round(span * 0.625);
        const m3 = y0 + Math.round(span * 0.875);

        const spaceDarks = [dark[m0], dark[m1], dark[m2], dark[m3]].sort((a, b) => a - b);
        const spaceRef = spaceDarks[1];
        if (spaceRef > 0.18) continue;

        if (span >= 32) {
          const q0 = y0 + Math.max(2, Math.round(span * 0.09));
          const q3 = l3 + Math.max(2, Math.round(span * 0.09));
          if (dark[q0] > 0.25 && dark[q3] > 0.25) continue;
        }

        const avgCov = (cov[y0] + cov[l1] + cov[l2] + cov[l3] + cov[l4]) / 5;
        const score = avgCov - spaceRef * 2;
        if (score > 0.45 && score > bestScore) {
          bestScore = score;
          bestSpan = span;
        }
      }

      if (bestSpan > 0) {
        rawHits.push({ strip: s, y0, span: bestSpan, score: bestScore });
        spanHistogram[bestSpan] += bestScore;
      }
    }
  }

  if (rawHits.length === 0) return [];

  let dominantSpan = minSpan;
  let maxHistVal = -1;
  for (let sp = minSpan; sp <= maxSpan; sp++) {
    let winSum = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = sp + d;
      if (idx >= minSpan && idx <= maxSpan) {
        winSum += spanHistogram[idx];
      }
    }
    if (winSum > maxHistVal) {
      maxHistVal = winSum;
      dominantSpan = sp;
    }
  }

  const spanTol = Math.max(4, Math.round(dominantSpan * 0.2));

  const stripCovered = Array.from({ length: numStrips }, () => new Uint8Array(height));
  for (const hit of rawHits) {
    if (Math.abs(hit.span - dominantSpan) <= spanTol) {
      const endY = Math.min(height - 1, hit.y0 + hit.span);
      const cov = stripCovered[hit.strip];
      for (let y = hit.y0; y <= endY; y++) {
        cov[y] = 1;
      }
    }
  }

  const votes = new Uint16Array(height);
  for (let y = 0; y < height; y++) {
    let v = 0;
    for (let s = 0; s < numStrips; s++) {
      v += stripCovered[s][y];
    }
    votes[y] = v;
  }

  const minStripVotes = 4;
  const rawBands: Array<{ top: number; bottom: number }> = [];
  let inBand = false;
  let bandStart = 0;

  for (let y = 0; y < height; y++) {
    if (votes[y] >= minStripVotes) {
      if (!inBand) {
        inBand = true;
        bandStart = y;
      }
    } else if (inBand) {
      inBand = false;
      const bandEnd = y - 1;
      if (bandEnd - bandStart >= dominantSpan * 0.65) {
        rawBands.push({ top: bandStart, bottom: bandEnd });
      }
    }
  }
  if (inBand && height - 1 - bandStart >= dominantSpan * 0.65) {
    rawBands.push({ top: bandStart, bottom: height - 1 });
  }

  const mergedBands: Array<{ top: number; bottom: number }> = [];
  for (const b of rawBands) {
    const prev = mergedBands[mergedBands.length - 1];
    if (prev && b.top - prev.bottom < dominantSpan * 0.35) {
      prev.bottom = b.bottom;
    } else {
      mergedBands.push({ ...b });
    }
  }

  if (mergedBands.length === 0) return [];

  return mergedBands.map((band, idx) => {
    const coreH = Math.max(dominantSpan, band.bottom - band.top);
    const prevBottom = idx > 0 ? mergedBands[idx - 1].bottom : -1;
    const nextTop = idx + 1 < mergedBands.length ? mergedBands[idx + 1].top : height;

    const maxUp =
      prevBottom >= 0
        ? Math.round(prevBottom + (band.top - prevBottom) * 0.42)
        : Math.max(0, Math.round(band.top - coreH * 1.45));
    const maxDown =
      nextTop < height
        ? Math.round(band.bottom + (nextTop - band.bottom) * 0.58)
        : Math.min(height, Math.round(band.bottom + coreH * 1.35));

    const cropTopPx = Math.max(maxUp, Math.round(band.top - coreH * 1.45));
    const cropBotPx = Math.min(maxDown, Math.round(band.bottom + coreH * 1.35));

    return {
      coreTop: band.top,
      coreBottom: band.bottom,
      cropTopNorm: Number(Math.max(0, cropTopPx / height).toFixed(4)),
      cropBottomNorm: Number(Math.min(1, cropBotPx / height).toFixed(4)),
    };
  });
}

export async function detectScoreStaffCards(
  scoreId: string,
  pdfBuffer: ArrayBuffer,
  stavesPerCard = 1
): Promise<{ cards: StudyCard[]; usedFallback: boolean; detectedStaffCount: number }> {
  const doc = await loadPdfDocument(pdfBuffer);
  const groupSize = Math.max(1, Math.min(4, stavesPerCard));
  const cards: StudyCard[] = [];
  let totalStavesFound = 0;
  let numPages = 1;

  try {
    numPages = doc.numPages;
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const targetWidth = 1050;
      const scale = targetWidth / baseVp.width;
      const vp = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const rgba = imgData.data;
      const pixelCount = canvas.width * canvas.height;
      const gray = new Uint8Array(pixelCount);
      for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
        gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
      }

      const bands = detectStavesFromGrayscale(gray, canvas.width, canvas.height);
      totalStavesFound += bands.length;

      for (let i = 0; i < bands.length; i += groupSize) {
        const chunk = bands.slice(i, i + groupSize);
        const yStart = chunk[0].cropTopNorm;
        const yEnd = chunk[chunk.length - 1].cropBottomNorm;

        const rect: CropRect = {
          x: 0.02,
          y: yStart,
          w: 0.96,
          h: Number(Math.max(0.04, yEnd - yStart).toFixed(4)),
        };

        const firstLineNum = i + 1;
        const lastLineNum = i + chunk.length;
        const lineLabel =
          chunk.length === 1
            ? `Zeile ${firstLineNum}`
            : `Zeile ${firstLineNum}–${lastLineNum}`;
        const label = doc.numPages > 1 ? `S.${pageNum} · ${lineLabel}` : lineLabel;

        cards.push(createNewStudyCard(scoreId, pageNum, label, rect));
      }
    }
  } finally {
    await doc.destroy();
  }

  if (cards.length === 0) {
    return {
      cards: buildAutoSectionCards(scoreId, numPages, 3),
      usedFallback: true,
      detectedStaffCount: 0,
    };
  }

  return {
    cards,
    usedFallback: false,
    detectedStaffCount: totalStavesFound,
  };
}

export interface DetectedBarBox {
  barIndex: number; // 1-based within snippet
  x: number; // 0..1 normalized within snippet
  y: number; // 0..1 normalized within snippet
  w: number; // 0..1 normalized within snippet
  h: number; // 0..1 normalized within snippet
}

/**
 * Detects individual measures (Takte) of arbitrary variable widths inside a cropped band
 * by finding the exact 5 staff lines and true geometric vertical barlines (Takttrennstriche),
 * rejecting noteheads, stems, flags, and beams while preserving narrow rest bars & wide 16th-note bars.
 */
export function detectBarsInSnippet(
  gray: Uint8Array,
  width: number,
  height: number
): DetectedBarBox[] {
  if (width < 120 || height < 24) {
    return [
      { barIndex: 1, x: 0.12, y: 0.02, w: 0.21, h: 0.96 },
      { barIndex: 2, x: 0.33, y: 0.02, w: 0.21, h: 0.96 },
      { barIndex: 3, x: 0.54, y: 0.02, w: 0.21, h: 0.96 },
      { barIndex: 4, x: 0.75, y: 0.02, w: 0.21, h: 0.96 },
    ];
  }

  const samples: number[] = [];
  const step = Math.max(1, Math.floor((width * height) / 2500));
  for (let i = 0; i < gray.length; i += step) samples.push(gray[i]);
  samples.sort((a, b) => a - b);
  const paper = Math.max(160, samples[Math.floor(samples.length * 0.85)]);
  const inkThresh = paper - 24;

  // Find 5-line staff row(s) inside this cropped band (span can be up to 88% of band height!)
  const xProbe0 = Math.round(width * 0.12);
  const xProbe1 = Math.round(width * 0.86);
  const probeW = Math.max(1, xProbe1 - xProbe0);

  const rowCov = new Float32Array(height);
  const rowDark = new Float32Array(height);
  for (let y = 0; y < height; y++) {
    let cov = 0;
    let dark = 0;
    const yPrev = Math.max(0, y - 1) * width;
    const yCurr = y * width;
    const yNext = Math.min(height - 1, y + 1) * width;
    for (let x = xProbe0; x < xProbe1; x++) {
      const g = gray[yCurr + x];
      if (g < paper - 12) dark += (paper - g) / paper;
      if (gray[yPrev + x] < inkThresh || g < inkThresh || gray[yNext + x] < inkThresh) {
        cov++;
      }
    }
    rowCov[y] = cov / probeW;
    rowDark[y] = dark / probeW;
  }

  const minSpan = Math.max(14, Math.round(height * 0.1));
  const maxSpan = Math.min(Math.round(height * 0.88), height - 5);

  interface StaffCand {
    y0: number;
    span: number;
    score: number;
  }

  const staffCandidates: StaffCand[] = [];
  for (let y0 = 2; y0 < height - minSpan - 2; y0++) {
    if (rowCov[y0] < 0.48) continue;
    let bestSpan = -1;
    let bestScore = 0;
    const uSpan = Math.min(maxSpan, height - 3 - y0);
    for (let span = minSpan; span <= uSpan; span++) {
      const l1 = y0 + Math.round(span * 0.25);
      const l2 = y0 + Math.round(span * 0.5);
      const l3 = y0 + Math.round(span * 0.75);
      const l4 = y0 + span;
      const minC = Math.min(rowCov[y0], rowCov[l1], rowCov[l2], rowCov[l3], rowCov[l4]);
      if (minC < 0.48) continue;

      const m0 = y0 + Math.round(span * 0.125);
      const m1 = y0 + Math.round(span * 0.375);
      const m2 = y0 + Math.round(span * 0.625);
      const m3 = y0 + Math.round(span * 0.875);
      const sp = [rowDark[m0], rowDark[m1], rowDark[m2], rowDark[m3]].sort((a, b) => a - b)[1];
      if (sp > 0.24) continue;

      const avgC = (rowCov[y0] + rowCov[l1] + rowCov[l2] + rowCov[l3] + rowCov[l4]) / 5;
      const sc = avgC - sp * 2;
      if (sc > 0.35 && sc > bestScore) {
        bestScore = sc;
        bestSpan = span;
      }
    }
    if (bestSpan > 0) {
      staffCandidates.push({ y0, span: bestSpan, score: bestScore });
    }
  }

  staffCandidates.sort((a, b) => b.score - a.score);
  const selectedStaves: StaffCand[] = [];
  for (const cand of staffCandidates) {
    const overlaps = selectedStaves.some(
      (s) =>
        Math.max(s.y0, cand.y0) <=
        Math.min(s.y0 + s.span, cand.y0 + cand.span) + cand.span * 0.35
    );
    if (!overlaps) selectedStaves.push(cand);
  }
  selectedStaves.sort((a, b) => a.y0 - b.y0);

  const staffRows =
    selectedStaves.length > 0
      ? selectedStaves.map((st, idx) => {
          const lineYs = [0, 0.25, 0.5, 0.75, 1].map((f) => {
            const approx = st.y0 + Math.round(st.span * f);
            let bestY = approx;
            let maxD = -1;
            for (let dy = -2; dy <= 2; dy++) {
              const yy = Math.max(0, Math.min(height - 1, approx + dy));
              if (rowDark[yy] > maxD) {
                maxD = rowDark[yy];
                bestY = yy;
              }
            }
            return bestY;
          });
          const prevMid =
            idx > 0
              ? ((selectedStaves[idx - 1].y0 + selectedStaves[idx - 1].span + lineYs[0]) / 2) /
                height
              : 0.02;
          const nextMid =
            idx + 1 < selectedStaves.length
              ? ((lineYs[4] + selectedStaves[idx + 1].y0) / 2) / height
              : 0.98;
          return {
            lineYs,
            topY: lineYs[0],
            botY: lineYs[4],
            boxTop: Number(Math.max(0.02, prevMid).toFixed(4)),
            boxBottom: Number(Math.min(0.98, nextMid).toFixed(4)),
          };
        })
      : [
          {
            lineYs: [0.28, 0.39, 0.5, 0.61, 0.72].map((f) => Math.round(height * f)),
            topY: Math.round(height * 0.28),
            botY: Math.round(height * 0.72),
            boxTop: 0.02,
            boxBottom: 0.98,
          },
        ];

  const allBars: DetectedBarBox[] = [];
  let nextBarIdx = 1;

  for (const row of staffRows) {
    const { lineYs, topY, botY } = row;
    const staffSpan = Math.max(12, botY - topY);
    const lineSpace = staffSpan / 4;

    // Exact horizontal start & end of the 5 staff lines
    const win = 6;
    let staffLeftX = Math.round(width * 0.03);
    let staffRightX = Math.round(width * 0.95);

    for (let x = 2; x < width - win - 2; x += 3) {
      let linesHit = 0;
      for (const ly of lineYs) {
        let hit = false;
        for (let dx = 0; dx < win && !hit; dx++) {
          if (
            gray[Math.max(0, ly - 1) * width + x + dx] < inkThresh ||
            gray[ly * width + x + dx] < inkThresh ||
            gray[Math.min(height - 1, ly + 1) * width + x + dx] < inkThresh
          ) {
            hit = true;
          }
        }
        if (hit) linesHit++;
      }
      if (linesHit >= 4) {
        staffLeftX = x;
        break;
      }
    }

    for (let x = width - 3; x > staffLeftX + 40; x -= 3) {
      let linesHit = 0;
      for (const ly of lineYs) {
        let hit = false;
        for (let dx = 0; dx < win && !hit; dx++) {
          if (
            gray[Math.max(0, ly - 1) * width + (x - dx)] < inkThresh ||
            gray[ly * width + (x - dx)] < inkThresh ||
            gray[Math.min(height - 1, ly + 1) * width + (x - dx)] < inkThresh
          ) {
            hit = true;
          }
        }
        if (hit) linesHit++;
      }
      if (linesHit >= 4) {
        staffRightX = x;
        break;
      }
    }

    const staffW = Math.max(100, staffRightX - staffLeftX);
    const clefZoneEndX = staffLeftX + Math.round(staffW * 0.085);
    const maxBarThickness = Math.max(4, Math.round(lineSpace * 0.46));

    // Detect true vertical barlines across all 4 inter-line spaces
    const barlineXs: number[] = [];
    for (let x = clefZoneEndX + 8; x <= staffRightX - 12; x++) {
      let spacesBridged = 0;
      let spaceRowsTotal = 0;
      let spaceRowsInked = 0;
      let bulgeRows = 0;

      for (let k = 0; k < 4; k++) {
        const sy0 = lineYs[k] + 2;
        const sy1 = lineYs[k + 1] - 2;
        if (sy1 < sy0) continue;
        let thisSpaceInked = 0;
        const thisSpaceLen = sy1 - sy0 + 1;

        for (let y = sy0; y <= sy1; y++) {
          const off = y * width;
          let ix = -1;
          if (gray[off + x] < inkThresh) ix = x;
          else if (gray[off + x - 1] < inkThresh) ix = x - 1;
          else if (gray[off + x + 1] < inkThresh) ix = x + 1;

          spaceRowsTotal++;
          if (ix >= 0) {
            thisSpaceInked++;
            spaceRowsInked++;

            // Connected horizontal ink width starting at ix (rejects noteheads, beams & flags!)
            let runW = 1;
            let lx = ix - 1;
            while (lx > staffLeftX && gray[off + lx] < inkThresh && runW <= maxBarThickness + 5) {
              runW++;
              lx--;
            }
            let rx = ix + 1;
            while (rx < staffRightX && gray[off + rx] < inkThresh && runW <= maxBarThickness + 5) {
              runW++;
              rx++;
            }
            if (runW > maxBarThickness) {
              bulgeRows++;
            }
          }
        }
        if (thisSpaceInked >= Math.max(1, Math.floor(thisSpaceLen * 0.8))) {
          spacesBridged++;
        }
      }

      if (
        bulgeRows >= 2 ||
        spacesBridged < 4 ||
        (spaceRowsTotal > 0 && spaceRowsInked / spaceRowsTotal < 0.88)
      ) {
        continue;
      }

      // Reject stems or outer-line noteheads protruding immediately 2..4px outside topY / botY
      let aboveAttached = 0;
      for (let dy = 2; dy <= 4; dy++) {
        const y = Math.max(0, topY - dy);
        if (
          gray[y * width + x] < inkThresh ||
          gray[y * width + Math.max(0, x - 2)] < inkThresh ||
          gray[y * width + Math.min(width - 1, x + 2)] < inkThresh
        ) {
          aboveAttached++;
        }
      }
      let belowAttached = 0;
      for (let dy = 2; dy <= 4; dy++) {
        const y = Math.min(height - 1, botY + dy);
        if (
          gray[y * width + x] < inkThresh ||
          gray[y * width + Math.max(0, x - 2)] < inkThresh ||
          gray[y * width + Math.min(width - 1, x + 2)] < inkThresh
        ) {
          belowAttached++;
        }
      }
      if (aboveAttached >= 2 || belowAttached >= 2) {
        continue;
      }

      barlineXs.push(x);
    }

    // Cluster nearby barline columns (merges double barlines || within 1.8% of staffW)
    const doubleBarMergePx = Math.max(6, Math.round(staffW * 0.018));
    const clusteredXs: number[] = [];
    let c0 = -1;
    let c1 = -1;
    for (const bx of barlineXs) {
      if (c0 < 0) {
        c0 = bx;
        c1 = bx;
      } else if (bx - c1 <= doubleBarMergePx) {
        c1 = bx;
      } else {
        clusteredXs.push(Math.round((c0 + c1) / 2));
        c0 = bx;
        c1 = bx;
      }
    }
    if (c0 >= 0) {
      clusteredXs.push(Math.round((c0 + c1) / 2));
    }

    // Preserve ALL real detected barlines (>= 5.5% staffW apart) without chopping wide measures!
    const minBarPx = Math.round(staffW * 0.055);
    const stopsPx = [clefZoneEndX];
    for (const bx of clusteredXs) {
      if (bx - stopsPx[stopsPx.length - 1] >= minBarPx && staffRightX - bx >= minBarPx) {
        stopsPx.push(bx);
      }
    }
    stopsPx.push(staffRightX);

    // Fallback to 4 equal parts ONLY if zero internal barlines exist at all
    if (stopsPx.length === 2) {
      const spanPx = staffRightX - clefZoneEndX;
      stopsPx.splice(
        1,
        0,
        clefZoneEndX + Math.round(spanPx * 0.25),
        clefZoneEndX + Math.round(spanPx * 0.5),
        clefZoneEndX + Math.round(spanPx * 0.75)
      );
    }

    for (let i = 0; i < stopsPx.length - 1; i++) {
      const x0Norm = Number((stopsPx[i] / width).toFixed(4));
      const x1Norm = Number((stopsPx[i + 1] / width).toFixed(4));
      allBars.push({
        barIndex: nextBarIdx++,
        x: x0Norm,
        y: row.boxTop,
        w: Number((x1Norm - x0Norm).toFixed(4)),
        h: Number((row.boxBottom - row.boxTop).toFixed(4)),
      });
    }
  }

  return allBars;
}
