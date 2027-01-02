// WebKit can end a composition before it sends the key that confirmed it, marked only by 229.
export const composing = ({ nativeEvent }: { nativeEvent: KeyboardEvent }) =>
  nativeEvent.isComposing || nativeEvent.keyCode === 229;
