"""GPT-2를 처음부터 짠 참고 코드입니다.

과제: 맨 아래 HF_NAMES와 load_hf_weights를 지우고 직접 다시 짠 뒤, `python test_gpt2.py`로 확인해 주세요.
"""
from dataclasses import dataclass

import torch
import torch.nn as nn
import torch.nn.functional as F


@dataclass
class GPTConfig:
    """기본값은 GPT-2(124M)다."""
    vocab_size: int = 50257
    block_size: int = 1024  # 한 번에 볼 수 있는 토큰 수
    n_layer: int = 12
    n_head: int = 12
    n_embd: int = 768


class CausalSelfAttention(nn.Module):
    def __init__(self, cfg):
        super().__init__()
        assert cfg.n_embd % cfg.n_head == 0
        self.n_head = cfg.n_head
        self.qkv = nn.Linear(cfg.n_embd, 3 * cfg.n_embd)  # q, k, v를 한 번에 만든다
        self.proj = nn.Linear(cfg.n_embd, cfg.n_embd)

    def forward(self, x):
        # x: (B, T, C). B는 문장 수, T는 토큰 수, C는 n_embd
        B, T, C = x.shape
        q, k, v = self.qkv(x).split(C, dim=-1)
        # head마다 따로 계산하도록 (B, head, T, C // head)로 바꾼다
        q, k, v = (t.view(B, T, self.n_head, C // self.n_head).transpose(1, 2) for t in (q, k, v))

        att = q @ k.transpose(-2, -1) / k.size(-1) ** 0.5  # (B, head, T, T)
        mask = torch.ones(T, T, dtype=torch.bool, device=x.device).tril()
        att = att.masked_fill(~mask, float("-inf"))  # 뒤에 오는 토큰은 보지 않는다
        out = att.softmax(dim=-1) @ v  # (B, head, T, C // head)

        return self.proj(out.transpose(1, 2).reshape(B, T, C))  # head를 다시 붙인다


class MLP(nn.Module):
    def __init__(self, cfg):
        super().__init__()
        self.fc = nn.Linear(cfg.n_embd, 4 * cfg.n_embd)
        self.proj = nn.Linear(4 * cfg.n_embd, cfg.n_embd)

    def forward(self, x):
        # GPT-2는 tanh로 근사한 GELU를 쓴다
        return self.proj(F.gelu(self.fc(x), approximate="tanh"))


class Block(nn.Module):
    def __init__(self, cfg):
        super().__init__()
        self.ln1 = nn.LayerNorm(cfg.n_embd)
        self.attn = CausalSelfAttention(cfg)
        self.ln2 = nn.LayerNorm(cfg.n_embd)
        self.mlp = MLP(cfg)

    def forward(self, x):
        # LayerNorm을 앞에 두고, 결과를 원래 값에 더한다
        x = x + self.attn(self.ln1(x))
        x = x + self.mlp(self.ln2(x))
        return x


class GPT(nn.Module):
    def __init__(self, cfg):
        super().__init__()
        self.cfg = cfg
        self.wte = nn.Embedding(cfg.vocab_size, cfg.n_embd)  # 토큰 벡터
        self.wpe = nn.Embedding(cfg.block_size, cfg.n_embd)  # 위치 벡터
        self.blocks = nn.ModuleList([Block(cfg) for _ in range(cfg.n_layer)])
        self.ln_f = nn.LayerNorm(cfg.n_embd)
        self.apply(self._init_weights)
        # 더해지는 쪽(residual)의 출력층은 층 수에 맞춰 작게 시작한다 (GPT-2 논문 2.3절)
        for block in self.blocks:
            for layer in (block.attn.proj, block.mlp.proj):
                nn.init.normal_(layer.weight, std=0.02 / (2 * cfg.n_layer) ** 0.5)

    @staticmethod
    def _init_weights(module):
        if isinstance(module, (nn.Linear, nn.Embedding)):
            nn.init.normal_(module.weight, std=0.02)
        if isinstance(module, nn.Linear):
            nn.init.zeros_(module.bias)

    def forward(self, idx):
        """토큰 번호 (B, T)를 받아 다음 토큰의 점수(logits) (B, T, vocab_size)를 낸다."""
        T = idx.size(1)
        assert T <= self.cfg.block_size
        x = self.wte(idx) + self.wpe(torch.arange(T, device=idx.device))
        for block in self.blocks:
            x = block(x)
        # 출력층은 토큰 벡터의 가중치를 같이 쓴다 (weight tying)
        return self.ln_f(x) @ self.wte.weight.T

    @torch.no_grad()
    def generate(self, idx, max_new_tokens):
        """점수가 가장 높은 토큰을 하나씩 이어 붙인다 (greedy)."""
        for _ in range(max_new_tokens):
            logits = self(idx[:, -self.cfg.block_size:])
            next_id = logits[:, -1].argmax(dim=-1, keepdim=True)
            idx = torch.cat([idx, next_id], dim=1)
        return idx


# 내 이름 -> Hugging Face 이름
HF_NAMES = {
    "ln1": "ln_1",
    "ln2": "ln_2",
    "attn.qkv": "attn.c_attn",
    "attn.proj": "attn.c_proj",
    "mlp.fc": "mlp.c_fc",
    "mlp.proj": "mlp.c_proj",
}


def load_hf_weights(model, hf_state):
    """Hugging Face GPT2LMHeadModel의 state_dict를 내 모델에 옮긴다.

    Hugging Face는 attention과 MLP의 가중치를 행과 열이 뒤바뀐 모양(Conv1D)으로 저장한다.
    """
    new_state = {}
    for name, mine in model.state_dict().items():
        hf_name = "transformer." + name.replace("blocks.", "h.")
        for ours, theirs in HF_NAMES.items():
            hf_name = hf_name.replace(f".{ours}.", f".{theirs}.")
        weight = hf_state[hf_name]
        if weight.dim() == 2 and ".c_" in hf_name:
            weight = weight.T
        assert weight.shape == mine.shape, f"{name}: {tuple(mine.shape)} != {tuple(weight.shape)}"
        new_state[name] = weight
    model.load_state_dict(new_state)
