import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url';
const MAX_TEXT = 200000;
const MAX_PDF_PAGES = 80;

function trimText(value) {
  const cleaned = String(value || '').replace(/\u0000/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) throw new Error('No se encontró texto legible en el documento.');
  if (cleaned.length > MAX_TEXT) throw new Error('El documento supera el límite de 200.000 caracteres. Divide el archivo en documentos más pequeños.');
  return cleaned;
}

export async function extractDocumentText(file) {
  if (!file) throw new Error('Selecciona un documento.');
  if (file.size > 12 * 1024 * 1024) throw new Error('El archivo supera el límite de 12 MB.');
  const name = file.name || 'documento';
  const extension = name.split('.').pop().toLowerCase();

  if (['txt','md','csv'].includes(extension)) {
    return { text: trimText(await file.text()), format: extension };
  }

  const buffer = await file.arrayBuffer();
  if (extension === 'pdf') {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
    if (pdf.numPages > MAX_PDF_PAGES) throw new Error('El PDF supera el límite de 80 páginas. Divide el documento.');
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => item.str || '').join(' '));
    }
    return { text: trimText(pages.join('\n\n')), format: 'pdf' };
  }

  if (['docx'].includes(extension)) {
    const imported = await import('mammoth/mammoth.browser');
    const mammoth = imported.default || imported;
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    return { text: trimText(result.value), format: 'docx' };
  }

  if (['xlsx','xls'].includes(extension)) {
    const imported = await import('xlsx');
    const XLSX = imported.default || imported;
    const workbook = XLSX.read(buffer, { type: 'array' });
    const sheets = workbook.SheetNames.map(sheetName => {
      const sheet = workbook.Sheets[sheetName];
      return 'HOJA: ' + sheetName + '\n' + XLSX.utils.sheet_to_csv(sheet);
    });
    return { text: trimText(sheets.join('\n\n')), format: extension };
  }

  if (extension === 'doc') throw new Error('El formato .doc antiguo no está soportado. Guarda el archivo como .docx o PDF.');
  throw new Error('Formato no compatible. Usa PDF, DOCX, XLSX, XLS, CSV, TXT o MD.');
}
