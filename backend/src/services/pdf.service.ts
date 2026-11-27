/**
 * Pure TypeScript PDF generator for Appampattu Mutta Mittai
 * Generates standards-compliant ISO 32000 / PDF 1.4 documents
 * Branded with authentic Appampattu Mutta Mittai heritage colors & official logo:
 * Royal Forest Green (#063D20), Warm Honey Gold (#F5B51B),
 * Warm Cream (#FFF4DD), and Cocoa Brown (#3A1C10).
 * Clean horizontal layout with zero sharp diagonal edges.
 */

import * as fs from 'fs';
import * as path from 'path';

interface OrderInvoiceData {
  id: string;
  customerName: string;
  phone: string;
  streetAddress?: string | null;
  city?: string | null;
  pincode?: string | null;
  totalAmount: number;
  status: string;
  createdAt: Date;
  paidAt?: Date | null;
  adminNotes?: string | null;
  product?: {
    weight: string;
    price: number;
  };
  transactionId?: string | null;
}

function escapePdfText(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, '');
}

class PDFBuilder {
  private objects: (string | Buffer)[] = [];

  addObject(content: string | Buffer): number {
    this.objects.push(content);
    return this.objects.length;
  }

  build(): Buffer {
    const header = Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1');
    const chunks: Buffer[] = [header];
    const offsets: number[] = [];
    let currentOffset = header.length;

    for (let i = 0; i < this.objects.length; i++) {
      offsets.push(currentOffset);
      const objHeader = Buffer.from(`${i + 1} 0 obj\n`, 'latin1');
      const objFooter = Buffer.from('\nendobj\n', 'latin1');
      const objBody = Buffer.isBuffer(this.objects[i])
        ? (this.objects[i] as Buffer)
        : Buffer.from(this.objects[i] as string, 'latin1');

      chunks.push(objHeader, objBody, objFooter);
      currentOffset += objHeader.length + objBody.length + objFooter.length;
    }

    const xrefOffset = currentOffset;
    let xref = `xref\n0 ${this.objects.length + 1}\n`;
    xref += '0000000000 65535 f \n';
    for (const offset of offsets) {
      xref += `${offset.toString().padStart(10, '0')} 00000 n \n`;
    }

    output_trailer:
    xref += `trailer\n<< /Size ${this.objects.length + 1} /Root 1 0 R >>\n`;
    xref += `startxref\n${xrefOffset}\n%%EOF\n`;

    chunks.push(Buffer.from(xref, 'latin1'));
    return Buffer.concat(chunks);
  }
}

let cachedLogoBuffer: Buffer | null = null;
let cachedLogoDims: { width: number; height: number } | null = null;

function getLogoImage(): { buffer: Buffer; width: number; height: number } | null {
  if (cachedLogoBuffer && cachedLogoDims) {
    return { buffer: cachedLogoBuffer, ...cachedLogoDims };
  }

  const possiblePaths = [
    path.join(__dirname, '../../assets/logo.jpg'),
    path.join(__dirname, '../assets/logo.jpg'),
    path.join(process.cwd(), 'assets/logo.jpg'),
    path.join(process.cwd(), 'src/assets/logo.jpg'),
    path.join(process.cwd(), 'backend/assets/logo.jpg'),
    'C:/Users/Ajai/Downloads/APPAMPATTUEGGSWEET_BACKEND/backend/assets/logo.jpg',
  ];

  for (const p of possiblePaths) {
    try {
      if (fs.existsSync(p)) {
        const buf = fs.readFileSync(p);
        let w = 1024;
        let h = 1024;
        let i = 0;
        while (i < buf.length - 8) {
          if (buf[i] === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc1 || buf[i + 1] === 0xc2)) {
            h = buf.readUInt16BE(i + 5);
            w = buf.readUInt16BE(i + 7);
            break;
          }
          i++;
        }
        cachedLogoBuffer = buf;
        cachedLogoDims = { width: w, height: h };
        return { buffer: buf, width: w, height: h };
      }
    } catch {
      // Continue search
    }
  }

  return null;
}

interface ParsedItem {
  description: string;
  unitPrice: number;
  qty: number;
  total: number;
}

function parseOrderItems(order: OrderInvoiceData): ParsedItem[] {
  const items: ParsedItem[] = [];
  const rawNotes = order.adminNotes?.split('|')[0]?.trim();

  if (rawNotes && (rawNotes.includes('x') || rawNotes.includes('X') || rawNotes.includes('×') || rawNotes.includes('*'))) {
    const parts = rawNotes.split(',').map((p) => p.trim()).filter(Boolean);
    for (const part of parts) {
      const match = part.match(/(?:(.+?)\s+)?(\d+(?:gm|kg))\s*[xX*×\u00D7]\s*(\d+)(?:\s*(?:@|\(|at)?\s*(?:Rs\.?|₹)?\s*(\d+(?:\.\d+)?)\)?)?/i);
      if (match) {
        const weight = match[2].toLowerCase();
        const qty = parseInt(match[3], 10) || 1;
        let unitPrice: number;

        if (match[4]) {
          unitPrice = parseFloat(match[4]);
        } else if (parts.length === 1 && order.product?.price !== undefined) {
          unitPrice = order.product.price;
        } else if (order.product && order.product.weight.toLowerCase() === weight) {
          unitPrice = order.product.price;
        } else if (parts.length === 1) {
          unitPrice = order.totalAmount / qty;
        } else {
          unitPrice = Math.round(order.totalAmount / qty);
        }

        const total = parts.length === 1 ? order.totalAmount : unitPrice * qty;

        items.push({
          description: `Appampattu Mutta Mittai - ${weight.toUpperCase()} Pack`,
          unitPrice,
          qty,
          total,
        });
      } else {
        items.push({
          description: `Appampattu Mutta Mittai (${part})`,
          unitPrice: order.totalAmount,
          qty: 1,
          total: order.totalAmount,
        });
      }
    }
  }

  if (items.length === 0) {
    if (order.product) {
      const weight = order.product.weight || '250gm';
      const unitPrice = order.product.price !== undefined ? order.product.price : order.totalAmount;
      const qty = Math.max(1, Math.round(order.totalAmount / (unitPrice || 1)));
      items.push({
        description: `Appampattu Mutta Mittai - ${weight.toUpperCase()} Pack`,
        unitPrice,
        qty,
        total: order.totalAmount,
      });
    } else {
      items.push({
        description: 'Appampattu Mutta Mittai - Traditional Egg Sweet Pack',
        unitPrice: order.totalAmount,
        qty: 1,
        total: order.totalAmount,
      });
    }
  }

  if (items.length === 1) {
    items[0].total = order.totalAmount;
    if (items[0].qty >= 1) {
      items[0].unitPrice = Number((order.totalAmount / items[0].qty).toFixed(2));
    }
  }

  return items;
}

export function generateOrderInvoicePDF(order: OrderInvoiceData): Buffer {
  const pdf = new PDFBuilder();

  const invoiceNo = order.id.slice(-7).toUpperCase();
  const txId =
    order.transactionId ||
    (order.adminNotes?.includes('Razorpay:')
      ? order.adminNotes.split('Razorpay:')[1]?.trim()
      : 'RZP_' + order.id.slice(-8).toUpperCase());

  const orderDate = new Date(order.paidAt || order.createdAt);
  const formattedDate = orderDate.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
  const shortDate = orderDate.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

  const parsedItems = parseOrderItems(order);
  const logo = getLogoImage();
  const stream: string[] = [];

  // ==============================================================
  // 1. TOP ACCENT BAR & BRAND HEADER (CLEAN HORIZONTAL DESIGN)
  // ==============================================================
  // Top Warm Honey Gold accent stripe (#F5B51B)
  stream.push('0.961 0.710 0.106 rg');
  stream.push('0 836 595.28 5.89 re f');

  // Company Official Logo (Emblem)
  if (logo) {
    stream.push('q');
    stream.push('76 0 0 76 38 744 cm');
    stream.push('/ImLogo Do');
    stream.push('Q');
  }

  // Brand Name & Tagline (Left side, next to logo)
  const brandTextX = logo ? 124 : 40;
  stream.push('BT');
  stream.push('0.024 0.239 0.125 rg'); // Royal Forest Green (#063D20)
  stream.push('/F2 17.5 Tf');
  stream.push(`${brandTextX} 800 Td`);
  stream.push(`(${escapePdfText('APPAMPATTU MUTTA MITTAI')}) Tj`);

  stream.push('0.85 0.55 0.05 rg'); // Deep Honey Gold
  stream.push('/F2 8.5 Tf');
  stream.push('0 -15 Td');
  stream.push(`(${escapePdfText('AUTHENTIC VILLAGE TRADITIONAL EGG SWEET')}) Tj`);

  stream.push('0.35 0.25 0.15 rg'); // Cocoa Brown
  stream.push('/F1 7.5 Tf');
  stream.push('0 -13 Td');
  stream.push(`(${escapePdfText('Villupuram Railway Station (1st Platform)  |  (+91) 78719 49015')}) Tj`);

  stream.push('0.024 0.239 0.125 rg'); // Royal Forest Green
  stream.push('/F3 8 Tf');
  stream.push('0 -12 Td');
  stream.push(`(${escapePdfText('www.appampattueggsweet.com')}) Tj`);
  stream.push('ET');

  // Right side of Header: INVOICE, Date & Metadata
  stream.push('BT');
  stream.push('0.024 0.239 0.125 rg'); // Royal Forest Green
  stream.push('/F2 26 Tf');
  stream.push('430 798 Td');
  stream.push(`(INVOICE) Tj`);

  stream.push('0.227 0.110 0.063 rg'); // Cocoa Brown
  stream.push('/F2 9.5 Tf');
  stream.push('0 -17 Td');
  stream.push(`(Invoice No: ${invoiceNo}) Tj`);

  stream.push('0.40 0.35 0.30 rg');
  stream.push('/F1 8.5 Tf');
  stream.push('0 -14 Td');
  stream.push(`(Date: ${escapePdfText(shortDate)}) Tj`);
  stream.push('ET');

  // Status Badge: Royal Forest Green Pill with White Bold text
  stream.push('0.024 0.239 0.125 rg');
  stream.push('430 746 125 18 re f');
  stream.push('0.961 0.710 0.106 rg');
  stream.push('430 746 3.5 18 re f');

  stream.push('BT');
  stream.push('1 1 1 rg');
  stream.push('/F2 8.5 Tf');
  stream.push('448 752 Td');
  stream.push('(PAID & VERIFIED) Tj');
  stream.push('ET');

  // Clean horizontal divider line separating Header from Content
  stream.push('0.024 0.239 0.125 rg');
  stream.push('0 728 595.28 3.5 re f');
  stream.push('0.961 0.710 0.106 rg');
  stream.push('0 725.5 595.28 2.5 re f');

  // ==============================================================
  // 2. CUSTOMER & ORDER DETAILS
  // ==============================================================
  const isPickup =
    order.city?.toUpperCase().includes('STORE PICKUP') ||
    order.city?.toUpperCase().includes('VILLUPURAM') ||
    (order.streetAddress && order.streetAddress.toUpperCase().includes('RAILWAY STATION')) ||
    (order.adminNotes && order.adminNotes.includes('[STORE PICKUP]'));

  // Customer Details (Left)
  stream.push('BT');
  stream.push('0.40 0.35 0.30 rg');
  stream.push('/F1 8.5 Tf');
  stream.push('40 702 Td');
  stream.push(`(Invoice To:) Tj`);

  stream.push('0.024 0.239 0.125 rg'); // Royal Forest Green
  stream.push('/F2 13 Tf');
  stream.push('0 -16 Td');
  stream.push(`(${escapePdfText(order.customerName.toUpperCase())}) Tj`);

  stream.push('0.85 0.55 0.05 rg'); // Honey Gold
  stream.push('/F2 8 Tf');
  stream.push('0 -15 Td');
  if (isPickup) {
    stream.push(`(Delivery: PICK UP IN STORE (Villupuram Railway Station)) Tj`);
  } else {
    stream.push(`(Delivery: HOME DELIVERY) Tj`);
  }

  stream.push('0.35 0.30 0.25 rg');
  stream.push('/F1 8 Tf');
  stream.push('0 -13 Td');
  if (order.streetAddress) {
    stream.push(`(${escapePdfText(order.streetAddress)}) Tj`);
    stream.push('0 -11 Td');
  }
  const cityLine = [order.city, order.pincode].filter(Boolean).join(' - ');
  if (cityLine) {
    stream.push(`(${escapePdfText(cityLine)}) Tj`);
    stream.push('0 -11 Td');
  }
  stream.push(`(Phone: +91 ${escapePdfText(order.phone)}) Tj`);
  stream.push('ET');

  // Order Metadata (Right)
  stream.push('BT');
  stream.push('0.40 0.35 0.30 rg');
  stream.push('/F1 8.5 Tf');
  stream.push('390 702 Td');
  stream.push(`(Invoice No.) Tj`);
  stream.push('0.227 0.110 0.063 rg');
  stream.push('/F2 8.5 Tf');
  stream.push('55 0 Td');
  stream.push(`(${invoiceNo}) Tj`);

  stream.push('0.40 0.35 0.30 rg');
  stream.push('/F1 8.5 Tf');
  stream.push('-55 -14 Td');
  stream.push(`(Txn Ref:) Tj`);
  stream.push('0.20 0.20 0.20 rg');
  stream.push('/F1 8.5 Tf');
  stream.push('55 0 Td');
  stream.push(`(${escapePdfText(txId.slice(0, 22))}) Tj`);

  stream.push('0.40 0.35 0.30 rg');
  stream.push('/F1 8.5 Tf');
  stream.push('-55 -14 Td');
  stream.push(`(Date:) Tj`);
  stream.push('0.20 0.20 0.20 rg');
  stream.push('/F1 8.5 Tf');
  stream.push('55 0 Td');
  stream.push(`(${escapePdfText(shortDate)}) Tj`);

  stream.push('0.024 0.239 0.125 rg');
  stream.push('/F2 8.5 Tf');
  stream.push('-55 -15 Td');
  stream.push(`(${isPickup ? 'Option: Store Pickup' : 'Option: Home Delivery'}) Tj`);
  stream.push('ET');

  // ==============================================================
  // 3. ITEMS TABLE (ROYAL FOREST GREEN & WARM PARCHMENT)
  // ==============================================================
  const tableX = 40;
  const tableW = 515.28;
  const headerY = 590;

  // Table Header Bar: Royal Forest Green (#063D20)
  stream.push('0.024 0.239 0.125 rg');
  stream.push(`${tableX} ${headerY} ${tableW} 25 re f`);

  // Gold accent line under header
  stream.push('0.961 0.710 0.106 rg');
  stream.push(`${tableX} ${headerY} ${tableW} 1.5 re f`);

  // Column Headers
  stream.push('BT');
  stream.push('1 1 1 rg');
  stream.push('/F2 8.5 Tf');
  stream.push(`${tableX + 12} ${headerY + 8} Td`);
  stream.push(`(SL#) Tj`);
  stream.push('40 0 Td');
  stream.push(`(PRODUCT DESCRIPTION) Tj`);
  stream.push('220 0 Td');
  stream.push(`(UNIT PRICE) Tj`);
  stream.push('64 0 Td');
  stream.push(`(QTY.) Tj`);
  stream.push('50 0 Td');
  stream.push(`(TOTAL) Tj`);
  stream.push('ET');

  // Table Body Grid: 6 rows of 25pt = 150pt
  const rowCount = 6;
  const rowH = 25;
  const bodyH = rowCount * rowH;
  const bodyBottomY = headerY - bodyH; // 440

  // Outer border with warm parchment divider
  stream.push('0.88 0.84 0.78 RG 0.75 w');
  stream.push(`${tableX} ${bodyBottomY} ${tableW} ${bodyH} re S`);

  // Column vertical lines
  const colDividerXs = [
    tableX + 45,  // SL# divider (85)
    tableX + 265, // Product divider (305)
    tableX + 345, // Unit Price divider (385)
    tableX + 410, // Qty divider (450)
  ];
  for (const divX of colDividerXs) {
    stream.push(`${divX} ${headerY} m ${divX} ${bodyBottomY} l S`);
  }

  // Horizontal row dividers
  for (let r = 1; r < rowCount; r++) {
    const rowLineY = headerY - r * rowH;
    stream.push(`${tableX} ${rowLineY} m ${tableX + tableW} ${rowLineY} l S`);
  }

  // Populate Row Contents
  for (let idx = 0; idx < rowCount; idx++) {
    const rowY = headerY - idx * rowH - 16;
    const slNumber = String(idx + 1).padStart(2, '0');
    const item = parsedItems[idx];

    if (idx === 0 && item) {
      stream.push('0.99 0.98 0.96 rg');
      stream.push(`${tableX + 0.5} ${headerY - rowH + 0.5} ${tableW - 1} ${rowH - 1} re f`);
    }

    stream.push('BT');
    stream.push('0.40 0.40 0.40 rg');
    stream.push('/F1 8.5 Tf');
    stream.push(`55 ${rowY} Td`);
    stream.push(`(${slNumber}) Tj`);

    if (item) {
      // Product Description in Royal Forest Green Bold
      stream.push('0.024 0.239 0.125 rg');
      stream.push('/F2 8.5 Tf');
      stream.push('38 0 Td');
      stream.push(`(${escapePdfText(item.description)}) Tj`);

      // Unit Price in Cocoa Brown
      stream.push('0.227 0.110 0.063 rg');
      stream.push('/F1 8.5 Tf');
      stream.push('205 0 Td');
      stream.push(`(Rs. ${item.unitPrice.toFixed(2)}) Tj`);

      // Qty
      stream.push('0.20 0.20 0.20 rg');
      stream.push('/F1 8.5 Tf');
      stream.push('72 0 Td');
      stream.push(`(${item.qty}) Tj`);

      // Total in Royal Forest Green Bold
      stream.push('0.024 0.239 0.125 rg');
      stream.push('/F2 8.5 Tf');
      stream.push('50 0 Td');
      stream.push(`(Rs. ${item.total.toFixed(2)}) Tj`);
    } else {
      stream.push('0.65 0.60 0.55 rg');
      stream.push('/F1 8.5 Tf');
      stream.push('365 0 Td');
      stream.push(`(Rs. 00.00) Tj`);
    }
    stream.push('ET');
  }

  // ==============================================================
  // 4. SUMMARY & TOTALS (RIGHT SIDE)
  // ==============================================================
  const subtotal = order.totalAmount;
  const totalsLeftX = 375;

  // Subtotal row
  stream.push('BT');
  stream.push('0.227 0.110 0.063 rg'); // Cocoa Brown
  stream.push('/F1 9 Tf');
  stream.push(`${totalsLeftX} 415 Td`);
  stream.push(`(Subtotal:) Tj`);
  stream.push('/F2 9.5 Tf');
  stream.push('0.024 0.239 0.125 rg'); // Royal Forest Green
  stream.push(`100 0 Td`);
  stream.push(`(Rs. ${subtotal.toFixed(2)}) Tj`);
  stream.push('ET');

  // Thin separator in warm parchment
  stream.push('0.88 0.84 0.78 rg');
  stream.push(`${totalsLeftX} 405 180.28 0.5 re f`);

  // Taxation row
  stream.push('BT');
  stream.push('0.40 0.40 0.40 rg');
  stream.push('/F1 9 Tf');
  stream.push(`${totalsLeftX} 390 Td`);
  stream.push(`(Taxation:) Tj`);
  stream.push('/F1 9 Tf');
  stream.push('0.20 0.20 0.20 rg');
  stream.push(`100 0 Td`);
  stream.push(`(Rs. 00.00) Tj`);
  stream.push('ET');

  // G. Total Royal Forest Green Banner (#063D20)
  stream.push('0.024 0.239 0.125 rg');
  stream.push(`${totalsLeftX - 10} 350 190.28 26 re f`);

  // Gold vertical accent bar on left of G. Total
  stream.push('0.961 0.710 0.106 rg');
  stream.push(`${totalsLeftX - 10} 350 4 26 re f`);

  stream.push('BT');
  stream.push('1 1 1 rg');
  stream.push('/F2 10.5 Tf');
  stream.push(`${totalsLeftX + 5} 359 Td`);
  stream.push(`(G. Total) Tj`);
  stream.push('/F2 11.5 Tf');
  stream.push('0.961 0.710 0.106 rg'); // Warm Honey Gold for the total amount
  stream.push('95 0 Td');
  stream.push(`(Rs. ${subtotal.toFixed(2)}) Tj`);
  stream.push('ET');

  // ==============================================================
  // 5. PAYMENT DETAILS & TERMS (LEFT SIDE)
  // ==============================================================
  stream.push('BT');
  stream.push('0.024 0.239 0.125 rg'); // Royal Forest Green
  stream.push('/F2 9.5 Tf');
  stream.push('40 415 Td');
  stream.push(`(PAYMENT DETAILS:) Tj`);
  stream.push('/F1 8 Tf');
  stream.push('0.35 0.30 0.25 rg');
  stream.push('0 -13 Td');
  stream.push(`(Method: Razorpay Online Gateway  |  Status: PAID & VERIFIED) Tj`);
  stream.push('0 -11 Td');
  stream.push(`(Transaction ID: ${escapePdfText(txId)}) Tj`);

  stream.push('0.024 0.239 0.125 rg');
  stream.push('/F2 9.5 Tf');
  stream.push('0 -20 Td');
  stream.push(`(TERMS AND CONDITIONS:) Tj`);
  stream.push('/F1 7.5 Tf');
  stream.push('0.40 0.35 0.30 rg');
  stream.push('0 -12 Td');
  stream.push(`(${escapePdfText('Store Pickup: Villupuram Railway Station (1st Platform) or Home Delivery.')}) Tj`);
  stream.push('0 -10 Td');
  stream.push(`(Freshly prepared authentic sweet made with pure milk, eggs, ghee and sugar.) Tj`);
  stream.push('0 -10 Td');
  stream.push(`(Best consumed within 7 days. Keep refrigerated for optimal taste & freshness.) Tj`);

  stream.push('0.024 0.239 0.125 rg');
  stream.push('/F3 11 Tf');
  stream.push('0 -22 Td');
  stream.push(`(Thank you for your purchase here!) Tj`);
  stream.push('ET');

  // ==============================================================
  // 6. STRAIGHT HERITAGE FOOTER (NO SHARP SLANTS)
  // ==============================================================
  // Full-width straight Royal Forest Green Footer Bar
  stream.push('0.024 0.239 0.125 rg');
  stream.push('0 30 595.28 44 re f');

  // Honey Gold top accent stripe
  stream.push('0.961 0.710 0.106 rg');
  stream.push('0 72 595.28 2 re f');

  // Contact info inside Forest Green footer banner in Warm Cream (#FFF4DD)
  stream.push('BT');
  stream.push('1.0 0.957 0.867 rg'); // Warm Cream
  stream.push('/F2 8 Tf');
  stream.push('36 48 Td');
  stream.push(`(${escapePdfText('(+91) 78719 49015')}) Tj`);
  stream.push('110 0 Td');
  stream.push(`(appampattueggsweets@gmail.com) Tj`);
  stream.push('140 0 Td');
  stream.push(`(Villupuram, Tamil Nadu) Tj`);
  stream.push('ET');

  // Signature block above footer
  stream.push('BT');
  stream.push('0.024 0.239 0.125 rg');
  stream.push('/F4 15 Tf');
  stream.push('425 96 Td');
  stream.push(`(Appampattu Sweets) Tj`);
  stream.push('ET');

  // Honey Gold line under signature
  stream.push('0.961 0.710 0.106 rg');
  stream.push('410 86 130 0.75 re f');

  // Signature title in Cocoa Brown
  stream.push('BT');
  stream.push('0.35 0.25 0.15 rg');
  stream.push('/F1 8.5 Tf');
  stream.push('430 76 Td');
  stream.push(`(Authorized Signatory) Tj`);
  stream.push('ET');

  const contentStream = stream.join('\n');

  // ==============================================================
  // 7. PDF DOCUMENT OBJECT HIERARCHY
  // ==============================================================
  pdf.addObject('<< /Type /Catalog /Pages 2 0 R >>');
  pdf.addObject('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');

  if (logo) {
    pdf.addObject(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R /F4 8 0 R >> /XObject << /ImLogo 9 0 R >> >> >>'
    );
  } else {
    pdf.addObject(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R /F4 8 0 R >> >> >>'
    );
  }

  pdf.addObject(
    `<< /Length ${Buffer.byteLength(contentStream, 'latin1')} >>\nstream\n${contentStream}\nendstream`
  );
  pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>');
  pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic >>');

  if (logo) {
    const imgDict = `<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.buffer.length} >>\nstream\n`;
    pdf.addObject(
      Buffer.concat([
        Buffer.from(imgDict, 'latin1'),
        logo.buffer,
        Buffer.from('\nendstream', 'latin1'),
      ])
    );
  }

  return pdf.build();
}
