import {defineConfig} from 'vite';
import path from 'node:path';
export default defineConfig({
 build:{outDir:'dist/client',emptyOutDir:true,sourcemap:false,rollupOptions:{input:path.resolve(__dirname,'passkey-lab.html')}}
});
