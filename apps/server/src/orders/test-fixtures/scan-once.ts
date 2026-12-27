import { mongoose } from '../../db/models';
import { advanceDueOrders } from '../service';

const uri=process.env.TEST_SIMULATOR_MONGO_URI;
if(!uri)throw new Error('Missing test database URI');
try {
  await mongoose.connect(uri);
  await advanceDueOrders();
} finally {
  await mongoose.disconnect();
}
