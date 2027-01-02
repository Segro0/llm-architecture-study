"""GPT-2 뼈대 코드입니다. forward 세 곳을 채워 주세요.
"""
import math
from dataclasses import dataclass

import torch
import torch.nn as nn
import torch.nn.functional as F


@dataclass
class GPTConfig:
    """기본값은 GPT-2(124M)입니다."""
    block_size: int = 1024  # 한 번에 볼 수 있는 토큰 수
    vocab_size: int = 50257
    n_layer: int = 12
    n_head: int = 12
    n_embd: int = 768


class CausalSelfAttention(nn.Module):
    def __init__(self, config):
        super().__init__()
        assert config.n_embd % config.n_head == 0
        self.n_head = config.n_head
        self.n_embd = config.n_embd
        self.c_attn = nn.Linear(config.n_embd, 3 * config.n_embd)  # q, k, v를 한 번에 만듭니다
        self.c_proj = nn.Linear(config.n_embd, config.n_embd)
        # 뒤에 오는 토큰을 가릴 때 쓰는 아래 삼각 행렬입니다
        mask = torch.tril(torch.ones(config.block_size, config.block_size))
        self.register_buffer("bias", mask.view(1, 1, config.block_size, config.block_size))

    def forward(self, x):
        """(B, T, C)를 받아 (B, T, C)를 냅니다. B는 문장 수, T는 토큰 수, C는 n_embd입니다.

        self.c_attn의 결과를 q, k, v 순서로 나누고, head마다 따로 계산합니다.
        각 토큰은 자기 뒤에 오는 토큰을 보지 않아야 합니다.
        """
        raise NotImplementedError("CausalSelfAttention.forward를 채워 주세요")


class MLP(nn.Module):
    def __init__(self, config):
        super().__init__()
        self.c_fc = nn.Linear(config.n_embd, 4 * config.n_embd)
        self.gelu = nn.GELU(approximate="tanh")  # GPT-2는 tanh로 근사한 GELU를 씁니다
        self.c_proj = nn.Linear(4 * config.n_embd, config.n_embd)

    def forward(self, x):
        return self.c_proj(self.gelu(self.c_fc(x)))


class Block(nn.Module):
    def __init__(self, config):
        super().__init__()
        self.ln_1 = nn.LayerNorm(config.n_embd)
        self.attn = CausalSelfAttention(config)
        self.ln_2 = nn.LayerNorm(config.n_embd)
        self.mlp = MLP(config)

    def forward(self, x):
        """attention과 MLP를 LayerNorm, residual 연결과 함께 GPT-2 순서로 잇습니다."""
        raise NotImplementedError("Block.forward를 채워 주세요")


class GPT(nn.Module):
    def __init__(self, config):
        super().__init__()
        self.config = config
        self.transformer = nn.ModuleDict(dict(
            wte=nn.Embedding(config.vocab_size, config.n_embd),  # 토큰 벡터
            wpe=nn.Embedding(config.block_size, config.n_embd),  # 위치 벡터
            h=nn.ModuleList([Block(config) for _ in range(config.n_layer)]),
            ln_f=nn.LayerNorm(config.n_embd),
        ))
        self.lm_head = nn.Linear(config.n_embd, config.vocab_size, bias=False)

    def forward(self, idx):
        """토큰 번호 (B, T)를 받아 다음 토큰의 점수(logits) (B, T, vocab_size)를 냅니다."""
        raise NotImplementedError("GPT.forward를 채워 주세요")

    @classmethod
    def from_pretrained(cls, model_type="gpt2"):
        """Hugging Face의 GPT-2 가중치를 불러옵니다."""
        from transformers import GPT2LMHeadModel

        hf = GPT2LMHeadModel.from_pretrained(model_type)
        c = hf.config
        model = cls(GPTConfig(block_size=c.n_positions, vocab_size=c.vocab_size,
                              n_layer=c.n_layer, n_head=c.n_head, n_embd=c.n_embd))
        source = hf.state_dict()
        for name, value in model.state_dict().items():
            if name.endswith(".attn.bias"):  # 위의 삼각 행렬은 가중치가 아닙니다
                continue
            weight = source[name]
            # Hugging Face는 아래 가중치를 행과 열이 뒤바뀐 모양(Conv1D)으로 저장합니다
            if name.endswith(("c_attn.weight", "c_fc.weight", "c_proj.weight")):
                weight = weight.T
            assert weight.shape == value.shape, f"{name}: {tuple(value.shape)} != {tuple(weight.shape)}"
            value.copy_(weight)
        return model

    @torch.no_grad()
    def generate(self, idx, max_new_tokens):
        """점수가 가장 높은 토큰을 하나씩 이어 붙입니다 (greedy)."""
        for _ in range(max_new_tokens):
            logits = self(idx[:, -self.config.block_size:])
            next_id = logits[:, -1].argmax(dim=-1, keepdim=True)
            idx = torch.cat([idx, next_id], dim=1)
        return idx


if __name__ == "__main__":
    import tiktoken

    encoding = tiktoken.get_encoding("gpt2")
    model = GPT.from_pretrained("gpt2").eval()
    idx = torch.tensor([encoding.encode("Hello, I'm a language model,")])
    print(encoding.decode(model.generate(idx, 30)[0].tolist()))
