const sample = "उत्तर प्रदेश में 3 एकड़ जमीन पर रबी की कौन सी फसल लगाऊँ?";
const encoded = JSON.stringify({ messages: [{ role: "user", content: sample }] });
const decoded = JSON.parse(encoded);
if (decoded.messages[0].content !== sample) {
  console.error("Hindi text was altered during JSON round-trip.");
  process.exit(1);
}
if (!/[ऀ-ॿ]/.test(decoded.messages[0].content)) {
  console.error("Devanagari characters were stripped.");
  process.exit(1);
}
console.log("Hindi JSON round-trip preserved Devanagari.");
