---
title: "참고 코드"
description: "이번 주 과제의 출발점"
order: 0
---

[참고 코드 고치기](../../../manage.html?week=01&folder=reference){.manage-link}

'내 과제' 화면의 **참고 코드 가져오기**로 내 폴더에 가져온다. `model.py`에서 `CausalSelfAttention`의 `forward`를 지우고 다시 짠 뒤 `python test_gpt2.py`로 확인한다.  
  
필요한 것: `torch`, `transformers`. 처음 실행하면 GPT-2 가중치(약 500MB)를 내려받는다.

## 코드

### model.py

``````python
{{< include model.py >}}
``````

### test_gpt2.py

``````python
{{< include test_gpt2.py >}}
``````
