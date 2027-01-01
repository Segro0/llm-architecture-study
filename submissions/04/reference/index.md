---
title: "참고 코드"
description: "이번 주 과제의 출발점"
order: 0
---

[참고 코드 고치기](../../../manage.html?week=04&folder=reference){.manage-link}

`model.py`는 GPT-2 구현이고 `test_gpt2.py`는 확인 코드입니다. `torch`와 `transformers`가 필요하며, 처음 실행할 때 GPT-2 가중치(약 500MB)를 내려받습니다.

## 코드

### model.py

``````python
{{< include model.py >}}
``````

### test_gpt2.py

``````python
{{< include test_gpt2.py >}}
``````
