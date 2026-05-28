from typing import Literal, NotRequired, TypedDict


class TraceItemAttributeKey(TypedDict):
    key: str
    name: str
    secondaryAliases: NotRequired[list[str]]
    attributeSource: dict[str, str | bool]
    attributeType: Literal["string", "number", "boolean"]
