// 주차 이름과 그 주에 올릴 파일. 여기서 바꾸면 weeks/의 페이지도 함께 고친다.
// 주차 이름은 index.qmd, _quarto.yml, assets/templates/에도 적혀 있다.
window.STUDY_WEEKS = [
 {
  "id": "01",
  "name": "신경망 기초",
  "slug": "01-neural-net",
  "files": [
   "tensor_autograd.py"
  ]
 },
 {
  "id": "02",
  "name": "역전파와 PyTorch 학습",
  "slug": "02-backprop",
  "files": [
   "train.py"
  ]
 },
 {
  "id": "03",
  "name": "Transformer",
  "slug": "03-transformer",
  "files": []
 },
 {
  "id": "04",
  "name": "GPT-2 구현과 가중치",
  "slug": "04-gpt2",
  "files": [
   "train_gpt2.py"
  ]
 },
 {
  "id": "05",
  "name": "데이터 로더와 초기화",
  "slug": "05-dataloader",
  "files": [
   "train_gpt2.py"
  ]
 },
 {
  "id": "06",
  "name": "학습 속도 최적화",
  "slug": "06-speed",
  "files": [
   "train_gpt2.py"
  ]
 },
 {
  "id": "07",
  "name": "스케줄러와 DDP",
  "slug": "07-ddp",
  "files": [
   "train_gpt2.py"
  ]
 },
 {
  "id": "08",
  "name": "데이터셋과 평가",
  "slug": "08-eval",
  "files": [
   "train_gpt2.py",
   "fineweb.py",
   "hellaswag.py"
  ]
 }
];
