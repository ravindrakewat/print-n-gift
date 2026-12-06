const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { numberToWords } = require('./invoiceService');

/**
 * A4 PDF of a bill (tax invoice / bill of supply), with UPI QR code and bank details.
 * The built-in PDF fonts have no ₹ sign, so amounts are written as "Rs."
 */

const rs = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');

const INK = '#1f2433';
const MUTED = '#5b6070';
const LINE = '#d9dbe3';
const BRAND = '#2b1d55';

const titleOf = (bill) => (bill.gst ? 'TAX INVOICE' : bill.seller?.gstin ? 'BILL OF SUPPLY' : 'BILL');

const generateBillPdf = async (bill, { pay = {}, upiLink = '' } = {}) => {
  const qr = upiLink ? await QRCode.toBuffer(upiLink, { margin: 1, width: 240 }) : null;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: true, info: { Title: `${titleOf(bill)} ${bill.billNumber}`, Author: bill.seller?.name || 'Print-N-Gift' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const L = 36;
    const R = doc.page.width - 36;
    const W = R - L;
    const s = bill.seller || {};
    const p = bill.partySnapshot || {};

    /* Header */
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(18).text(s.name || 'Print-N-Gift', L, 36, { width: W * 0.6 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(8.5);
    if (s.address) doc.text(s.address, { width: W * 0.6 });
    const contact = [s.phone && `Ph: ${s.phone}`, s.email].filter(Boolean).join('  |  ');
    if (contact) doc.text(contact, { width: W * 0.6 });
    if (s.gstin) doc.fillColor(INK).font('Helvetica-Bold').text(`GSTIN: ${s.gstin}${s.state ? `   State: ${s.state} (${s.stateCode})` : ''}`, { width: W * 0.6 });
    const headerBottom = doc.y;

    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(15).text(titleOf(bill), L + W * 0.6, 36, { width: W * 0.4, align: 'right' });
    doc.fillColor(INK).font('Helvetica').fontSize(9);
    const meta = [
      ['Bill No.', bill.billNumber],
      ['Date', day(bill.billDate)],
      ...(bill.dueDate ? [['Due date', day(bill.dueDate)]] : []),
      ...(bill.enquiryNumber ? [['Order ref.', bill.enquiryNumber]] : []),
    ];
    let my = 58;
    meta.forEach(([k, v]) => {
      doc.fillColor(MUTED).text(k, L + W * 0.55, my, { width: W * 0.2, align: 'right' });
      doc.fillColor(INK).font('Helvetica-Bold').text(v, L + W * 0.76, my, { width: W * 0.24, align: 'right' });
      doc.font('Helvetica');
      my += 13;
    });

    let y = Math.max(headerBottom, my) + 10;
    doc.moveTo(L, y).lineTo(R, y).strokeColor(BRAND).lineWidth(1.2).stroke();
    y += 8;

    /* Bill to */
    doc.fillColor(MUTED).fontSize(8).font('Helvetica-Bold').text('BILL TO', L, y);
    doc.fillColor(INK).fontSize(10.5).text(p.firmName || p.name || '', L, y + 11, { width: W * 0.6 });
    doc.font('Helvetica').fontSize(8.5).fillColor(INK);
    if (p.firmName && p.name) doc.text(p.name, { width: W * 0.6 });
    if (p.address) doc.fillColor(MUTED).text(p.address, { width: W * 0.6 });
    const pc = [p.phone && `Ph: ${p.phone}`, p.email].filter(Boolean).join('  |  ');
    if (pc) doc.fillColor(MUTED).text(pc, { width: W * 0.6 });
    if (p.gstin) doc.fillColor(INK).font('Helvetica-Bold').text(`GSTIN: ${p.gstin}`, { width: W * 0.6 });
    const toBottom = doc.y;
    if (bill.gst && bill.placeOfSupply) {
      doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text('Place of supply', L + W * 0.6, y, { width: W * 0.4, align: 'right' });
      doc.fillColor(INK).font('Helvetica-Bold').text(bill.placeOfSupply, { width: W * 0.4, align: 'right' });
      doc.font('Helvetica').fillColor(MUTED).text(bill.interState ? 'Inter-state (IGST)' : 'Within state (CGST + SGST)', { width: W * 0.4, align: 'right' });
      if (bill.priceMode === 'INCLUSIVE') doc.text('Rates include GST', { width: W * 0.4, align: 'right' });
    }
    y = Math.max(toBottom, doc.y) + 12;

    /* Items table */
    const cols = bill.gst
      ? [
          ['#', 18, 'left'],
          ['Description', 0, 'left'],
          ['Qty', 62, 'right'],
          ['Rate', 62, 'right'],
          ['GST', 34, 'right'],
          ['Taxable', 70, 'right'],
          ['Amount', 74, 'right'],
        ]
      : [
          ['#', 18, 'left'],
          ['Description', 0, 'left'],
          ['Qty', 70, 'right'],
          ['Rate', 70, 'right'],
          ['Disc.', 56, 'right'],
          ['Amount', 80, 'right'],
        ];
    const fixed = cols.reduce((sum, c) => sum + c[1], 0);
    cols[1][1] = W - fixed;
    const xs = [];
    cols.reduce((x, c) => (xs.push(x), x + c[1]), L);

    const head = () => {
      doc.rect(L, y, W, 18).fill('#eeeaf6');
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(8);
      cols.forEach(([label, w, align], i) => doc.text(label, xs[i] + 3, y + 5, { width: w - 6, align }));
      y += 20;
    };
    head();

    doc.font('Helvetica').fontSize(8.5).fillColor(INK);
    (bill.items || []).forEach((it, idx) => {
      const sub = [
        it.type === 'SQFT' ? `${num(it.width)} ft x ${num(it.height)} ft${it.pieces > 1 ? ` x ${it.pieces} pcs` : ''}` : '',
        it.hsn ? `HSN/SAC ${it.hsn}` : '',
        bill.gst && it.discount ? `Disc. ${rs(it.discount)}` : '',
      ]
        .filter(Boolean)
        .join('  ·  ');
      const descW = cols[1][1] - 6;
      const h = Math.max(doc.heightOfString(it.description, { width: descW }) + (sub ? doc.heightOfString(sub, { width: descW }) + 2 : 0), 12) + 8;
      if (y + h > doc.page.height - 60) {
        doc.addPage();
        y = 36;
        head();
        doc.font('Helvetica').fontSize(8.5).fillColor(INK);
      }
      const cells = bill.gst
        ? [String(idx + 1), null, `${num(it.quantity)} ${it.unit}`, num(it.rate), `${num(it.gstRate)}%`, num(it.taxableValue), num(it.total)]
        : [String(idx + 1), null, `${num(it.quantity)} ${it.unit}`, num(it.rate), it.discount ? num(it.discount) : '-', num(it.total)];
      cells.forEach((c, i) => {
        if (i === 1) {
          doc.fillColor(INK).text(it.description, xs[i] + 3, y + 4, { width: descW });
          if (sub) doc.fillColor(MUTED).fontSize(7.5).text(sub, xs[i] + 3, doc.y + 1, { width: descW }).fontSize(8.5);
        } else {
          doc.fillColor(INK).text(c, xs[i] + 3, y + 4, { width: cols[i][1] - 6, align: cols[i][2] });
        }
      });
      y += h;
      doc.moveTo(L, y).lineTo(R, y).strokeColor(LINE).lineWidth(0.5).stroke();
    });

    /* Totals */
    const rows = [];
    if (bill.gst) {
      rows.push(['Taxable value', rs(bill.taxableValue)]);
      if (bill.interState) rows.push(['IGST', rs(bill.igst)]);
      else rows.push(['CGST', rs(bill.cgst)], ['SGST', rs(bill.sgst)]);
    } else {
      rows.push(['Subtotal', rs(bill.subtotal)]);
    }
    if (bill.roundOff) rows.push(['Round off', `${bill.roundOff > 0 ? '+' : ''}${rs(bill.roundOff)}`]);
    const needed = rows.length * 14 + 120;
    if (y + needed > doc.page.height - 50) {
      doc.addPage();
      y = 36;
    }
    y += 8;
    const tx = L + W * 0.55;
    const tw = W * 0.45;
    doc.fontSize(9);
    rows.forEach(([k, v]) => {
      doc.font('Helvetica').fillColor(MUTED).text(k, tx, y, { width: tw * 0.55 });
      doc.fillColor(INK).text(v, tx + tw * 0.55, y, { width: tw * 0.45, align: 'right' });
      y += 14;
    });
    doc.rect(tx, y, tw, 22).fill(BRAND);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11).text('Total', tx + 6, y + 6, { width: tw * 0.5 });
    doc.text(rs(bill.grandTotal), tx + tw * 0.4, y + 6, { width: tw * 0.6 - 6, align: 'right' });
    y += 28;
    if (bill.status !== 'CANCELLED') {
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Paid', tx, y, { width: tw * 0.55 });
      doc.fillColor(INK).text(rs(bill.amountPaid), tx + tw * 0.55, y, { width: tw * 0.45, align: 'right' });
      y += 14;
      doc.font('Helvetica-Bold').fillColor(bill.balance > 0 ? '#b42318' : '#067647').text(bill.balance > 0 ? 'Balance due' : 'Fully paid', tx, y, { width: tw * 0.55 });
      doc.text(rs(bill.balance), tx + tw * 0.55, y, { width: tw * 0.45, align: 'right' });
      y += 16;
    }

    // Amount in words, on the left beside the totals.
    const wordsTop = y - (rows.length * 14 + 28 + (bill.status !== 'CANCELLED' ? 30 : 0));
    doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('AMOUNT IN WORDS', L, wordsTop, { width: W * 0.5 });
    doc.font('Helvetica').fontSize(9).fillColor(INK).text(numberToWords(bill.grandTotal), L, doc.y + 2, { width: W * 0.5 });
    if (bill.gst && bill.totalTax) doc.fillColor(MUTED).fontSize(8).text(`Total GST: ${rs(bill.totalTax)}`, L, doc.y + 4, { width: W * 0.5 });
    y = Math.max(y, doc.y) + 12;

    /* Payment details + QR */
    const hasBank = pay.accountNumber && pay.ifsc;
    if ((qr || hasBank || pay.upiId) && bill.status !== 'CANCELLED') {
      if (y + 110 > doc.page.height - 50) {
        doc.addPage();
        y = 36;
      }
      doc.moveTo(L, y).lineTo(R, y).strokeColor(LINE).lineWidth(0.5).stroke();
      y += 8;
      let textX = L;
      if (qr && bill.balance > 0) {
        doc.image(qr, L, y, { width: 86 });
        doc.font('Helvetica').fontSize(7).fillColor(MUTED).text('Scan to pay with any UPI app', L - 4, y + 88, { width: 94, align: 'center' });
        textX = L + 100;
      }
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('PAYMENT DETAILS', textX, y);
      doc.font('Helvetica').fontSize(9).fillColor(INK);
      if (pay.upiId) doc.text(`UPI: ${pay.upiId}`, textX, doc.y + 3);
      if (hasBank) {
        doc.text(`A/c name: ${pay.accountName || s.name}`, textX, doc.y + 2);
        doc.text(`A/c no.: ${pay.accountNumber}   IFSC: ${pay.ifsc}`, textX, doc.y + 2);
        if (pay.bankName || pay.branch) doc.text([pay.bankName, pay.branch].filter(Boolean).join(', '), textX, doc.y + 2);
      }
      y = Math.max(y + (qr && bill.balance > 0 ? 100 : 0), doc.y) + 8;
    }

    /* Notes, terms, signature */
    if (y + 90 > doc.page.height - 40) {
      doc.addPage();
      y = 36;
    }
    const leftW = W * 0.6;
    let ny = y;
    if (bill.notes) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('NOTES', L, ny, { width: leftW });
      doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(bill.notes, L, doc.y + 2, { width: leftW });
      ny = doc.y + 8;
    }
    if (bill.terms) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('TERMS', L, ny, { width: leftW });
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(bill.terms, L, doc.y + 2, { width: leftW });
    }
    doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(`For ${s.name || 'Print-N-Gift'}`, L + W * 0.62, y + 4, { width: W * 0.38, align: 'right' });
    doc.moveTo(L + W * 0.7, y + 52).lineTo(R, y + 52).strokeColor(LINE).stroke();
    doc.fontSize(8).fillColor(MUTED).text('Authorised signatory', L + W * 0.62, y + 56, { width: W * 0.38, align: 'right' });

    if (!bill.gst) {
      doc.fontSize(7).fillColor(MUTED).text(s.gstin ? 'This is a bill of supply; no GST is charged.' : '', L, doc.page.height - 50, { width: W, align: 'center' });
    }

    /* Stamp */
    const stamp = bill.status === 'CANCELLED' ? ['CANCELLED', '#b42318'] : bill.paymentStatus === 'PAID' ? ['PAID', '#067647'] : null;
    if (stamp) {
      doc.save();
      doc.switchToPage(0);
      doc.rotate(-18, { origin: [R - 120, 150] });
      doc.font('Helvetica-Bold').fontSize(30).fillColor(stamp[1]).opacity(0.18).text(stamp[0], R - 230, 140, { width: 220, align: 'center' });
      doc.restore();
    }

    doc.end();
  });
};

/* ─── Shared pieces for receipts and statements ─────────── */

const newDoc = (title, author) => {
  const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: true, info: { Title: title, Author: author || 'Print-N-Gift' } });
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  return { doc, done };
};

/** Shop name / address on the left, a title and key facts on the right. Returns the y below. */
const header = (doc, s, title, meta) => {
  const L = 36;
  const R = doc.page.width - 36;
  const W = R - L;
  doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(18).text(s.name || 'Print-N-Gift', L, 36, { width: W * 0.6 });
  doc.fillColor(MUTED).font('Helvetica').fontSize(8.5);
  if (s.address) doc.text(s.address, { width: W * 0.6 });
  const contact = [s.phone && `Ph: ${s.phone}`, s.email].filter(Boolean).join('  |  ');
  if (contact) doc.text(contact, { width: W * 0.6 });
  if (s.gstin) doc.fillColor(INK).font('Helvetica-Bold').text(`GSTIN: ${s.gstin}`, { width: W * 0.6 });
  const left = doc.y;
  doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(15).text(title, L + W * 0.55, 36, { width: W * 0.45, align: 'right' });
  let my = 58;
  doc.fontSize(9);
  meta.forEach(([k, v]) => {
    doc.font('Helvetica').fillColor(MUTED).text(k, L + W * 0.5, my, { width: W * 0.22, align: 'right' });
    doc.fillColor(INK).font('Helvetica-Bold').text(v, L + W * 0.73, my, { width: W * 0.27, align: 'right' });
    my += 13;
  });
  const y = Math.max(left, my) + 10;
  doc.moveTo(L, y).lineTo(R, y).strokeColor(BRAND).lineWidth(1.2).stroke();
  return y + 10;
};

const partyBlock = (doc, label, p, y) => {
  const L = 36;
  const W = doc.page.width - 72;
  doc.fillColor(MUTED).fontSize(8).font('Helvetica-Bold').text(label, L, y);
  doc.fillColor(INK).fontSize(10.5).text(p.firmName || p.name || '', L, y + 11, { width: W * 0.6 });
  doc.font('Helvetica').fontSize(8.5);
  if (p.firmName && p.name) doc.fillColor(INK).text(p.name, { width: W * 0.6 });
  if (p.address) doc.fillColor(MUTED).text(p.address, { width: W * 0.6 });
  if (p.phone) doc.fillColor(MUTED).text(`Ph: ${p.phone}`, { width: W * 0.6 });
  if (p.gstin) doc.fillColor(INK).font('Helvetica-Bold').text(`GSTIN: ${p.gstin}`, { width: W * 0.6 });
  return doc.y + 14;
};

const signature = (doc, s, y) => {
  const L = 36;
  const R = doc.page.width - 36;
  const W = R - L;
  doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(`For ${s.name || 'Print-N-Gift'}`, L + W * 0.62, y, { width: W * 0.38, align: 'right' });
  doc.moveTo(L + W * 0.7, y + 46).lineTo(R, y + 46).strokeColor(LINE).lineWidth(0.5).stroke();
  doc.fontSize(8).fillColor(MUTED).text('Authorised signatory', L + W * 0.62, y + 50, { width: W * 0.38, align: 'right' });
};

const stampOn = (doc, text, color) => {
  const R = doc.page.width - 36;
  doc.save();
  doc.switchToPage(0);
  doc.rotate(-18, { origin: [R - 120, 150] });
  doc.font('Helvetica-Bold').fontSize(30).fillColor(color).opacity(0.18).text(text, R - 230, 140, { width: 220, align: 'center' });
  doc.restore();
};

/** A4 payment receipt. */
const generateReceiptPdf = async (r) => {
  const { doc, done } = newDoc(`Receipt ${r.receiptNumber}`, r.seller?.name);
  const L = 36;
  const R = doc.page.width - 36;
  const W = R - L;
  let y = header(doc, r.seller || {}, 'PAYMENT RECEIPT', [
    ['Receipt No.', r.receiptNumber],
    ['Date', day(r.date)],
  ]);
  y = partyBlock(doc, 'RECEIVED FROM', r.party || {}, y);

  doc.rect(L, y, W, 54).fill('#eeeaf6');
  doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('AMOUNT RECEIVED', L + 12, y + 10);
  doc.fillColor(BRAND).fontSize(20).text(rs(r.amount), L + 12, y + 22, { width: W * 0.5 });
  doc.fillColor(INK).font('Helvetica').fontSize(9).text(numberToWords(Math.round(r.amount)), L + W * 0.45, y + 14, { width: W * 0.55 - 12, align: 'right' });
  y += 66;

  const rows = [
    ['Paid by', r.paidVia],
    ...(r.reference && r.reference !== r.razorpayPaymentId ? [['Reference / UTR', r.reference]] : []),
    ...(r.razorpayPaymentId ? [['Razorpay payment ID', r.razorpayPaymentId]] : []),
    ...(r.note ? [['Note', r.note]] : []),
  ];
  doc.fontSize(9);
  rows.forEach(([k, v]) => {
    doc.font('Helvetica').fillColor(MUTED).text(k, L, y, { width: W * 0.3 });
    doc.fillColor(INK).text(v, L + W * 0.3, y, { width: W * 0.7 });
    y = Math.max(y + 14, doc.y + 3);
  });
  y += 8;

  if (r.allocations?.length || r.advance > 0) {
    doc.rect(L, y, W, 18).fill('#eeeaf6');
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(8);
    doc.text('ADJUSTED AGAINST', L + 6, y + 5, { width: W * 0.4 });
    doc.text('BILL TOTAL', L + W * 0.4, y + 5, { width: W * 0.2, align: 'right' });
    doc.text('THIS PAYMENT', L + W * 0.6, y + 5, { width: W * 0.2, align: 'right' });
    doc.text('BILL BALANCE NOW', L + W * 0.8, y + 5, { width: W * 0.2 - 6, align: 'right' });
    y += 22;
    doc.font('Helvetica').fontSize(9).fillColor(INK);
    (r.allocations || []).forEach((a) => {
      doc.text(`Bill ${a.billNumber}`, L + 6, y, { width: W * 0.4 });
      doc.text(a.billTotal != null ? rs(a.billTotal) : '-', L + W * 0.4, y, { width: W * 0.2, align: 'right' });
      doc.text(rs(a.amount), L + W * 0.6, y, { width: W * 0.2, align: 'right' });
      doc.text(a.billBalance != null ? rs(a.billBalance) : '-', L + W * 0.8, y, { width: W * 0.2 - 6, align: 'right' });
      y += 15;
      doc.moveTo(L, y - 2).lineTo(R, y - 2).strokeColor(LINE).lineWidth(0.5).stroke();
    });
    if (r.advance > 0) {
      doc.text('Kept as advance', L + 6, y, { width: W * 0.4 });
      doc.text(rs(r.advance), L + W * 0.6, y, { width: W * 0.2, align: 'right' });
      y += 15;
    }
    y += 6;
  }
  if (r.status !== 'VOID') {
    const bal = r.accountBalance;
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(bal > 0.5 ? '#b42318' : '#067647');
    doc.text(bal > 0.5 ? `Total still due on your account: ${rs(bal)}` : bal < -0.5 ? `Advance with us: ${rs(-bal)}` : 'Nothing due on your account. Thank you!', L, y, { width: W });
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(`As on ${day(new Date())}`, L, doc.y + 1);
    y = doc.y + 18;
  } else {
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#b42318').text(`This payment was cancelled${r.voidReason ? `: ${r.voidReason}` : ''}.`, L, y, { width: W });
    y = doc.y + 18;
  }
  signature(doc, r.seller || {}, y);
  doc.fontSize(7).fillColor(MUTED).text('This is a computer-generated receipt.', L, doc.page.height - 50, { width: W, align: 'center' });
  if (r.status === 'VOID') stampOn(doc, 'CANCELLED', '#b42318');
  else stampOn(doc, 'RECEIVED', '#067647');
  doc.end();
  return done;
};

const bal = (v) => (v > 0.005 ? `${rs(v)} Dr` : v < -0.005 ? `${rs(-v)} Cr` : rs(0));

/** A4 account statement (ledger) for a customer. */
const generateStatementPdf = async (st, seller) => {
  const p = st.party || {};
  const { doc, done } = newDoc(`Statement ${p.firmName || p.name}`, seller?.name);
  const L = 36;
  const R = doc.page.width - 36;
  const W = R - L;
  let y = header(doc, seller || {}, 'ACCOUNT STATEMENT', [
    ['From', day(st.from)],
    ['To', day(st.to)],
  ]);
  y = partyBlock(doc, 'CUSTOMER', p, y);

  const cols = [
    ['Date', 64, 'left'],
    ['Details', 0, 'left'],
    ['Bill (Dr)', 78, 'right'],
    ['Paid (Cr)', 78, 'right'],
    ['Balance', 90, 'right'],
  ];
  cols[1][1] = W - cols.reduce((s2, c) => s2 + c[1], 0);
  const xs = [];
  cols.reduce((x, c) => (xs.push(x), x + c[1]), L);
  const head = () => {
    doc.rect(L, y, W, 18).fill('#eeeaf6');
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(8);
    cols.forEach(([label, w, align], i) => doc.text(label, xs[i] + 3, y + 5, { width: w - 6, align }));
    y += 20;
    doc.font('Helvetica').fontSize(8.5).fillColor(INK);
  };
  const row = (cells, { bold = false } = {}) => {
    const h = Math.max(doc.heightOfString(cells[1], { width: cols[1][1] - 6 }), 11) + 7;
    if (y + h > doc.page.height - 60) {
      doc.addPage();
      y = 36;
      head();
    }
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
    cells.forEach((c, i) => doc.fillColor(i === 3 && c ? '#067647' : INK).text(c, xs[i] + 3, y + 3, { width: cols[i][1] - 6, align: cols[i][2] }));
    y += h;
    doc.moveTo(L, y).lineTo(R, y).strokeColor(LINE).lineWidth(0.5).stroke();
  };
  head();
  row([day(st.from), 'Opening balance', '', '', bal(st.opening)], { bold: true });
  (st.entries || []).forEach((e) => {
    const details = e.kind === 'BILL' ? `${e.ref} - ${e.description}` : [e.description, e.receiptNumber && `Receipt ${e.receiptNumber}`, e.ref].filter(Boolean).join(' - ');
    row([day(e.date), details.replace(/₹/g, 'Rs.'), e.debit ? num(e.debit) : '', e.credit ? num(e.credit) : '', bal(e.balance)]);
  });
  if (!st.entries?.length) row(['', 'No bills or payments in this period.', '', '', '']);
  row(['', 'Total for the period', num(st.totalBilled), num(st.totalReceived), bal(st.closing)], { bold: true });

  y += 12;
  if (y + 60 > doc.page.height - 50) {
    doc.addPage();
    y = 36;
  }
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(st.closing > 0.005 ? '#b42318' : '#067647');
  doc.text(st.closing > 0.005 ? `Balance due on ${day(st.to)}: ${rs(st.closing)}` : st.closing < -0.005 ? `Advance on ${day(st.to)}: ${rs(-st.closing)}` : `Nothing due on ${day(st.to)}`, L, y, { width: W });
  doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text('Dr = amount you owe us · Cr = advance with us', L, doc.y + 2);
  signature(doc, seller || {}, doc.y + 14);

  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i += 1) {
    doc.switchToPage(i);
    doc.fontSize(7).fillColor(MUTED).text(`Page ${i + 1} of ${pages.count}`, L, doc.page.height - 48, { width: W, align: "center", lineBreak: false });
  }
  doc.end();
  return done;
};

module.exports = { generateBillPdf, generateReceiptPdf, generateStatementPdf, titleOf };
