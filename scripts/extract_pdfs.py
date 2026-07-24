import os
import pypdf

BOOKLETS_DIR = os.path.join(os.path.dirname(__file__), '../uploaded_booklets')
OUTPUT_DIR = os.path.join(os.path.dirname(__file__), '../data/extracted')

os.makedirs(OUTPUT_DIR, exist_ok=True)

files = [f for f in os.listdir(BOOKLETS_DIR) if f.endswith('.pdf')]
print(f"Found {len(files)} PDF booklets to extract.")

for file in files:
    filePath = os.path.join(BOOKLETS_DIR, file)
    outputPath = os.path.join(OUTPUT_DIR, file.replace('.pdf', '.txt'))
    
    try:
        reader = pypdf.PdfReader(filePath)
        text_content = []
        for i, page in enumerate(reader.pages):
            page_text = page.extract_text()
            if page_text:
                text_content.append(f"--- PAGE {i+1} ---\n" + page_text)
        
        full_text = "\n\n".join(text_content)
        with open(outputPath, 'w', encoding='utf-8') as out_file:
            out_file.write(full_text)
            
        print(f"[Extracted Successfully] {file} -> {len(full_text)} chars ({len(reader.pages)} pages)")
    except Exception as e:
        print(f"[Error Extracting {file}]: {e}")

print("--- PDF TEXT EXTRACTION COMPLETE ---")
