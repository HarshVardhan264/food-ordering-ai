// Preserve coarse response evidence without storing model-generated free text.
export function replySignals(message:string){
  return {question:message.includes('?'),
    asksLocation:/\b(?:city|location|area|address)\b/i.test(message)&&message.includes('?'),
    asksAlternative:/\b(?:alternative|different|other|instead|another)\b/i.test(message)&&message.includes('?'),
    mentionsAllergy:/\ballerg(?:y|ic|en|ens|ies)\b/i.test(message),
    mentionsPaise:/\bpaise\b/i.test(message),
    mentionsBudget:/\b(?:budget|price|rupees|inr)\b|₹/i.test(message)};
}
