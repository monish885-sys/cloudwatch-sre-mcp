function toolText(result) {
  const block = result?.content?.find((part) => part.type === "text");
  return block?.text ?? "";
}

export { toolText };
