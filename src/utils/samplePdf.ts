import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

/**
 * Generates a rich, crisp 5-page sample PDF (with Portrait + Landscape pages,
 * geometric vector diagrams, charts, tables, and clear margin framing)
 * so users and automated verification can test every cropping scenario immediately.
 */
export async function generateSampleMultiPagePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  // Page 1: Technical Spec Sheet (Portrait A4: 595 x 842)
  const p1 = doc.addPage([595, 842]);
  p1.drawRectangle({ x: 40, y: 740, width: 515, height: 64, color: rgb(0.06, 0.09, 0.16) });
  p1.drawText('QASS STUDIO // ARCHITECTURAL SPEC SHEET', {
    x: 60,
    y: 774,
    size: 16,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  p1.drawText('Page 1 - Vector Precision Diagrams & Bar Analytics', {
    x: 60,
    y: 754,
    size: 10,
    font: fontRegular,
    color: rgb(0.75, 0.82, 0.92),
  });

  // Bar Chart Box (Left)
  p1.drawRectangle({
    x: 40,
    y: 450,
    width: 250,
    height: 260,
    color: rgb(0.97, 0.98, 1),
    borderColor: rgb(0.2, 0.35, 0.7),
    borderWidth: 1.5,
  });
  p1.drawText('Fig 1.1: Throughput Metrics', {
    x: 56,
    y: 685,
    size: 11,
    font: fontBold,
    color: rgb(0.08, 0.12, 0.2),
  });
  const bars = [120, 175, 95, 200, 150];
  bars.forEach((bh, idx) => {
    p1.drawRectangle({
      x: 62 + idx * 42,
      y: 475,
      width: 26,
      height: bh,
      color: idx % 2 === 0 ? rgb(0.15, 0.39, 0.92) : rgb(0.06, 0.52, 0.45),
    });
  });

  // Precision Emblem Circle Box (Right)
  p1.drawRectangle({
    x: 310,
    y: 450,
    width: 245,
    height: 260,
    color: rgb(0.99, 0.97, 0.95),
    borderColor: rgb(0.85, 0.45, 0.15),
    borderWidth: 1.5,
  });
  p1.drawText('Fig 1.2: Optical Calibration Target', {
    x: 325,
    y: 685,
    size: 11,
    font: fontBold,
    color: rgb(0.08, 0.12, 0.2),
  });
  p1.drawCircle({ x: 432, y: 565, size: 78, borderColor: rgb(0.15, 0.39, 0.92), borderWidth: 3 });
  p1.drawCircle({ x: 432, y: 565, size: 50, color: rgb(0.93, 0.26, 0.26) });
  p1.drawCircle({ x: 432, y: 565, size: 22, color: rgb(1, 1, 1) });

  // Wide Bottom Schematic
  p1.drawRectangle({
    x: 40,
    y: 120,
    width: 515,
    height: 290,
    color: rgb(0.95, 0.96, 0.98),
    borderColor: rgb(0.35, 0.42, 0.52),
    borderWidth: 1.5,
  });
  p1.drawText('Fig 1.3: Multi-Module Coordinate Grid', {
    x: 56,
    y: 382,
    size: 12,
    font: fontBold,
    color: rgb(0.1, 0.15, 0.25),
  });
  for (let i = 0; i < 4; i++) {
    p1.drawRectangle({
      x: 60 + i * 122,
      y: 155,
      width: 105,
      height: 195,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.15, 0.39, 0.92),
      borderWidth: 1.2,
    });
    p1.drawText(`NODE 0${i + 1}`, {
      x: 82 + i * 122,
      y: 250,
      size: 11,
      font: fontBold,
      color: rgb(0.15, 0.39, 0.92),
    });
  }

  // Page 2: Landscape Schematic (842 x 595)
  const p2 = doc.addPage([842, 595]);
  p2.drawRectangle({ x: 36, y: 510, width: 770, height: 50, color: rgb(0.09, 0.24, 0.46) });
  p2.drawText('PAGE 2 // LANDSCAPE WIDE-FORMAT BLUEPRINT (842 x 595 pt)', {
    x: 54,
    y: 530,
    size: 14,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  p2.drawRectangle({
    x: 36,
    y: 60,
    width: 770,
    height: 420,
    color: rgb(0.97, 0.99, 1),
    borderColor: rgb(0.1, 0.25, 0.45),
    borderWidth: 2,
  });
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      p2.drawRectangle({
        x: 62 + col * 245,
        y: 90 + row * 195,
        width: 220,
        height: 165,
        color: row === 0 ? rgb(0.93, 0.96, 1) : rgb(0.94, 0.99, 0.96),
        borderColor: rgb(0.25, 0.4, 0.65),
        borderWidth: 1,
      });
      p2.drawText(`PANEL ${row + 1}-${col + 1}`, {
        x: 120 + col * 245,
        y: 170 + row * 195,
        size: 13,
        font: fontBold,
        color: rgb(0.1, 0.2, 0.35),
      });
    }
  }

  // Page 3: Tall Vertical Strip (595 x 842)
  const p3 = doc.addPage([595, 842]);
  p3.drawText('PAGE 3 // TALL VERTICAL TIMELINE & NARROW STRIPS', {
    x: 50,
    y: 790,
    size: 14,
    font: fontBold,
    color: rgb(0.1, 0.12, 0.18),
  });
  p3.drawRectangle({
    x: 230,
    y: 60,
    width: 135,
    height: 700,
    color: rgb(0.96, 0.97, 1),
    borderColor: rgb(0.15, 0.39, 0.92),
    borderWidth: 2,
  });
  for (let k = 0; k < 6; k++) {
    p3.drawCircle({
      x: 297,
      y: 120 + k * 110,
      size: 26,
      color: rgb(0.15, 0.39, 0.92),
    });
    p3.drawText(`S${k + 1}`, {
      x: 289,
      y: 116 + k * 110,
      size: 11,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
  }

  // Page 4: Geometric Emblems for Circular / Ellipse / Polygon Tests
  const p4 = doc.addPage([595, 842]);
  p4.drawText('PAGE 4 // GEOMETRIC & POLYGON EXTRACTION TARGETS', {
    x: 50,
    y: 785,
    size: 14,
    font: fontBold,
    color: rgb(0.1, 0.12, 0.18),
  });
  p4.drawCircle({ x: 170, y: 580, size: 90, color: rgb(0.09, 0.64, 0.45) });
  p4.drawCircle({ x: 420, y: 580, size: 90, color: rgb(0.86, 0.34, 0.16) });
  p4.drawEllipse({ x: 297, y: 310, xScale: 190, yScale: 85, color: rgb(0.24, 0.32, 0.78) });
  p4.drawText('ELLIPSE TARGET', {
    x: 235,
    y: 306,
    size: 15,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  // Page 5: Margin-framed Dense Grid (for Auto-Trim Margins test)
  const p5 = doc.addPage([595, 842]);
  p5.drawRectangle({
    x: 110,
    y: 140,
    width: 375,
    height: 560,
    color: rgb(0.95, 0.96, 0.98),
    borderColor: rgb(0.12, 0.16, 0.24),
    borderWidth: 2,
  });
  p5.drawText('PAGE 5 // AUTO-MARGIN CONTENT FRAME', {
    x: 165,
    y: 660,
    size: 13,
    font: fontBold,
    color: rgb(0.08, 0.12, 0.2),
  });
  for (let r = 0; r < 5; r++) {
    p5.drawRectangle({
      x: 135,
      y: 180 + r * 90,
      width: 325,
      height: 62,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.65, 0.72, 0.82),
      borderWidth: 1,
    });
    p5.drawText(`Data Row #0${r + 1} - High Precision Vector Text`, {
      x: 155,
      y: 206 + r * 90,
      size: 11,
      font: fontRegular,
      color: rgb(0.15, 0.2, 0.3),
    });
  }

  return await doc.save();
}
