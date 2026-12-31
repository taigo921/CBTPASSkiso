const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const expected = {
  'E1-2-023': ['E1.json', 'D', '171aa07cdfb7a5dc1cedd67549c5b2fee1d20cffd9fe93e7c0aee21bb89b2c7b'],
  'E1-2-039': ['E1.json', 'D', '7d449a6996e08b92a726de9b389fcc04fc9f7175218e64fbc9da802d608dba2b'],
  'E1-2-043': ['E1.json', 'C', '88104330c9bf32299dff3d41262d2e5f7eb074a44101b4ba905c5f6c88c598ca'],
  'E1-5-008': ['E1.json', 'C', 'be74703d6c36aed0dd743f7c97c3473d0917d95cdaef12cd357184150618f7ae'],
  'E2-1-021': ['E2.json', 'B', '45468123d54a4db4dff946d33d97c11197fed6e43b7c7c47bb0ab1fb1c7d0353'],
  'E2-2-014': ['E2.json', 'D', '17dc88c7d2355bcd63e9f2e07c7ed867b8e195319ef38feedb9106c4b4b2733b'],
  'E2-4-1-024': ['E2.json', 'C', '8ec1b69b2b94f024bc216eda0343ddeb59ea2204996c4e4bf532a54594c675e7'],
  'E2-4-1-025': ['E2.json', 'D', 'd29c5abb30461647c25ad2a560b4f31a168a018e270189dad52b866bd5c8399e'],
  'E2-4-5-111': ['E2.json', 'C', 'f0d0216dbaaad6393892fbeb1b981641d48fa19114afd66bf5f76c96644d0a2d'],
  'E2-4-5-112': ['E2.json', 'E', 'cb77f8ebb7236a935f25562b8ab9b58cbf994682bf448fea33d580b2ef2ae600'],
  'E2-4-10-188': ['E2.json', 'B', 'a5ece7ced034fbc58ee1498e1162b57393a02a57984ed7269af3cd6158d651fb'],
  'E2-4-10-190': ['E2.json', 'E', '78a044ff10a7c6ea4b5ad4b96e20b3c73bd5280812b063c31000d82d23225003'],
  'E3-1-028': ['E3.json', 'E', '20dfc74b385f16bf336d84824f036161a66a2eff2a377b61ee4064d84714f602'],
  'E3-3-3-080': ['E3.json', 'A', '8d1fd05f5d9cb6265bab2a38ea9cc304b7a93a66feeabd9aa074a08d89773b17'],
  'E3-3-3-100': ['E3.json', 'A', '958d85c1e648d172c8e4c2f571765fedb1bff5808e3588f607aa3431aae56155'],
  'E3-3-3-112': ['E3.json', 'E', 'a4cfbb388ef6c4e7cec802da296ae094df74e2e26dd361ad2d114858ec364b11'],
  'E3-3-3-116': ['E3.json', 'C', '8d55c07f5a747b7d73d9eb7f1c8aff64b329ec0ff8b3ac81641558ed49b9de9c'],
  'E3-4-1-001': ['E3.json', 'C', '0e926fcd6983321c9d9afed6c4f52a50efba773009a8ffcc70be2fdbce735532'],
  'E3-4-2-083': ['E3.json', 'C', '6e156fde048622c4a55b15ee5916d888216ed27212e66820420fc5369f1a2233'],
  'E3-4-2-091': ['E3.json', 'D', 'df73564794f02b42b09e4d74d65d459131aa1b74a54610a71586801cd0039ff5'],
  'E4-1-026': ['E4.json', 'A', '7b1da688552cd7233d773fbfa8e24081f7ee53098dbfceefd95999b808c7924f'],
  'E4-1-035': ['E4.json', 'B', '81696dc82cb492e4fd7949bb4e51837f9e62bb141bd537658a82878ee6021640'],
  'E4-1-043': ['E4.json', 'C', '1a5997da8ed4c1f2a4211f8ca6913031f252ee0bd9db16916b62521d67d11c88'],
  'E5-2-009': ['E5.json', 'E', '57ccf6a5cc6b96e83d3068f4cc1a9889074411f2564e6ad51693cf87deae74d5'],
};

const cache = new Map();
const questions = filename => {
  if (!cache.has(filename)) {
    cache.set(filename, JSON.parse(fs.readFileSync(path.join(__dirname, '../data', filename), 'utf8')));
  }
  return cache.get(filename);
};
const imageBytes = question => Buffer.from(
  String(question.image_base64).replace(/^data:[^;]+;base64,/, ''),
  'base64',
);
const sha = question => crypto.createHash('sha256').update(imageBytes(question)).digest('hex');

for (const [uid, [filename, answer, expectedSha]] of Object.entries(expected)) {
  const matches = questions(filename).filter(question => question.uid === uid);
  assert.equal(matches.length, 1, `${uid} must exist exactly once in ${filename}`);
  const question = matches[0];
  assert.match(question.image_base64, /^data:image\/webp;base64,/, `${uid} must use a WebP data URI`);
  assert.equal(question.answer, answer, `${uid} answer must remain unchanged`);
  assert.equal(sha(question), expectedSha, `${uid} must keep the visually reviewed complete figure`);
}

const e1Questions = questions('E1.json');
const e1_2_038 = e1Questions.find(question => question.uid === 'E1-2-038');
const e1_2_039 = e1Questions.find(question => question.uid === 'E1-2-039');
assert.ok(e1_2_038 && e1_2_039, 'E1-2-038 and E1-2-039 must both exist');
assert.notEqual(sha(e1_2_039), sha(e1_2_038), 'E1-2-039 must not reuse E1-2-038 image');

console.log(`PASS audit clinical images: ${Object.keys(expected).length} reviewed figures keep fixed SHA-256 and answers`);
