const pdfParse = require('pdf-parse');
const fs = require('fs');

console.log('pdfParse type:', typeof pdfParse);
console.log('pdfParse keys:', Object.keys(pdfParse));

try {
    const buffer = Buffer.from("Test PDF Content");
    pdfParse(buffer).then(data => {
        console.log('Text:', data.text);
    }).catch(e => console.error(e));
} catch (e) {
    console.error('Crash:', e);
}
