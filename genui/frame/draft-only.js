// Paseo's delivery callback commits the choice and clears the entire queue.
// The Pi sandbox can only offer a draft, so neither transition is valid here.
export { DISMISSED_ANSWER } from "paseo-plugin-genui/shared/logic/answer";
export { queueOf, setQueued, useReplyQueue } from "paseo-plugin-genui/client/reply-queue";
export const answerThenDeliver = (_previous, _text, _setAnswer, offer) => offer();
export const clearQueue = () => {};
