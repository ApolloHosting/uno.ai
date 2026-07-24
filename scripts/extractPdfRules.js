const fs = require('fs');
const path = require('path');
const { PDFParse } = require('pdf-parse');

const BOOKLETS_DIR = path.join(__dirname, '../uploaded_booklets');
const OUTPUT_DIR = path.join(__dirname, '../data/extracted');

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

async function extractAllPdfs() {
  const files = fs.readdirSync(BOOKLETS_DIR).filter(f => f.endsWith('.pdf'));
  console.log(`Found ${files.length} PDF booklets to process.`);

  for (const file of files) {
    const filePath = path.join(BOOKLETS_DIR, file);
    const dataBuffer = fs.readFileSync(filePath);
    const uint8Array = new Uint8Array(dataBuffer);

    try {
      const parser = new PDFParse(uint8Array);
      await parser.load();
      const textResult = await parser.getText();
      
      const outputTextPath = path.join(OUTPUT_DIR, file.replace('.pdf', '.txt'));
      fs.writeFileSync(outputTextPath, textResult);
      console.log(`[Extracted Successfully] ${file} -> ${textResult.length} chars (Saved to data/extracted/${file.replace('.pdf', '.txt')})`);
    } catch (err) {
      console.error(`[Error Extracting ${file}]`, err.message);
    }
  }
}

extractAllPdfs();
