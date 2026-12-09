import {defineConfig} from 'vite'; import {resolve,dirname} from 'node:path'; import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'../..');
export default defineConfig({
  root,
  plugins:[{
    name:'runner-achievement-config',
    generateBundle(){
      const fileName='asset/js/runner-achievements.js';
      this.emitFile({type:'asset',fileName,source:readFileSync(resolve(root,fileName))});
    }
  }],
  build:{outDir:resolve(here,'dist'),emptyOutDir:true,rollupOptions:{input:resolve(root,'index.html')}}
});
