"""내가 짠 GPT가 Hugging Face의 GPT-2와 같은지 확인하는 파일입니다.

실행: python test_gpt2.py  (pytest test_gpt2.py도 된다)
필요: torch, transformers. 처음 실행할 때 GPT-2 가중치(약 500MB)를 내려받습니다.
"""
from functools import lru_cache

import torch
from transformers import AutoTokenizer, GPT2LMHeadModel

from model import GPT, GPTConfig, load_hf_weights

TEXT = "The quick brown fox jumps over the lazy dog. In a hole in the ground there lived"


@lru_cache
def load():
    tokenizer = AutoTokenizer.from_pretrained("gpt2")
    hf = GPT2LMHeadModel.from_pretrained("gpt2").eval()
    model = GPT(GPTConfig()).eval()
    load_hf_weights(model, hf.state_dict())
    return tokenizer, hf, model


def test_causal():
    """뒤 토큰을 바꿔도 앞 위치의 출력은 그대로여야 한다. 작은 설정이라 금방 끝난다."""
    torch.manual_seed(0)
    model = GPT(GPTConfig(vocab_size=100, block_size=16, n_layer=2, n_head=4, n_embd=64)).eval()
    a = torch.randint(0, 100, (1, 10))
    b = a.clone()
    b[0, 6:] = (b[0, 6:] + 1) % 100
    with torch.no_grad():
        out_a, out_b = model(a), model(b)
    assert torch.allclose(out_a[:, :6], out_b[:, :6], atol=1e-5), "뒤 토큰이 앞 출력을 바꾼다"
    assert not torch.allclose(out_a[:, 6:], out_b[:, 6:], atol=1e-5), "바꾼 토큰이 출력에 안 보인다"


def test_logits():
    tokenizer, hf, model = load()
    idx = tokenizer(TEXT, return_tensors="pt").input_ids
    with torch.no_grad():
        diff = (model(idx) - hf(idx).logits).abs().max().item()
    print(f"logit 차이의 최댓값: {diff:.2e}")
    assert diff < 1e-3, "Hugging Face와 출력이 다르다"


def test_greedy():
    tokenizer, hf, model = load()
    idx = tokenizer(TEXT, return_tensors="pt").input_ids
    mine = model.generate(idx, 20)
    theirs = hf.generate(idx, max_new_tokens=20, do_sample=False, pad_token_id=tokenizer.eos_token_id)
    print("생성:", tokenizer.decode(mine[0]))
    assert torch.equal(mine, theirs), "생성한 토큰이 Hugging Face와 다르다"


if __name__ == "__main__":
    test_causal()
    test_logits()
    test_greedy()
    print("모두 통과")
