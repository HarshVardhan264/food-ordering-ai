import {describe,expect,it} from 'vitest';
import {replySignals} from './signals';
describe('privacy preserving reply signals',()=>{
  it('records question topics and does not persist free text',()=>{
    const result=replySignals('Could you pick a different city? secret-token');
    expect(result).toMatchObject({question:true,asksLocation:true,asksAlternative:true});
    expect(JSON.stringify(result)).not.toContain('secret-token');
  });
  it('captures allergy and currency terms without inventing questions',()=>{
    expect(replySignals('That conflicts with your egg allergy.')).toMatchObject({question:false,mentionsAllergy:true});
    expect(replySignals('Under 150 paise?').mentionsPaise).toBe(true);
    expect(replySignals('Within ₹150?').mentionsBudget).toBe(true);
  });
});
