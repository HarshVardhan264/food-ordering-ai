import { describe,expect,it,vi } from 'vitest';
const calls=vi.hoisted(()=>({constructor:vi.fn()}));
vi.mock('@langchain/google-genai',()=>({
  ChatGoogleGenerativeAI:class {
    constructor(options:unknown){calls.constructor(options);}
    withStructuredOutput(){return {invoke:vi.fn()};}
  }
}));
import { makeGeminiPlanner } from './graph';
describe('provider retry configuration',()=>{
  it('limits the model client to two retries',()=>{
    makeGeminiPlanner({apiKey:'test-only',model:'test-model'});
    expect(calls.constructor).toHaveBeenCalledWith(expect.objectContaining({maxRetries:2}));
  });
});

