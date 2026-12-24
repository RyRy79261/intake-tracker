import { serve, type Port } from "./remote";

serve(globalThis as unknown as Port);
