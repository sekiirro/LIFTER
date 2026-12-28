import { forgiveAddress } from './lib/address-limit';

// Runs before React and before Next.js takes hold of the address.
forgiveAddress(window.history);
