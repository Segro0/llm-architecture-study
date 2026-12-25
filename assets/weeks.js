// 주차 이름과 그 주에 올릴 파일. 여기서 바꾸면 weeks/의 페이지도 함께 고친다.
// 주차 이름은 index.qmd, _quarto.yml, site.html, assets/manage.js, assets/templates/에도 적혀 있다.
window.STUDY_WEEKS = [
 {
  "id": "01",
  "name": "GPT",
  "slug": "01-gpt",
  "files": [
   "model.py",
   "test_gpt2.py"
  ]
 },
 {
  "id": "02",
  "name": "토크나이저, 데이터, 학습",
  "slug": "02-training",
  "files": [
   "tokenizer.py",
   "data.py",
   "train.py"
  ]
 },
 {
  "id": "03",
  "name": "GPT small 학습, 평가, 추론",
  "slug": "03-gpt-small",
  "files": [
   "train.py",
   "config.json",
   "eval.py",
   "generate.py",
   "loss.csv"
  ]
 },
 {
  "id": "04",
  "name": "LLaMA, GQA",
  "slug": "04-llama",
  "files": [
   "model.py",
   "test_llama.py"
  ]
 },
 {
  "id": "05",
  "name": "Chinchilla, Mixtral",
  "slug": "05-chinchilla-mixtral",
  "files": [
   "moe.py",
   "test_moe.py"
  ]
 },
 {
  "id": "06",
  "name": "선형 attention, Gated DeltaNet",
  "slug": "06-linear-attention",
  "files": [
   "linear_attn.py",
   "gated_deltanet.py",
   "test_state.py"
  ]
 },
 {
  "id": "07",
  "name": "LLaDA, DiffusionGemma",
  "slug": "07-diffusion",
  "files": [
   "dlm.py",
   "sample.py",
   "test_dlm.py"
  ]
 },
 {
  "id": "08",
  "name": "Dory, 총정리",
  "slug": "08-loop",
  "files": [
   "loop.py",
   "test_loop.py"
  ]
 }
];
