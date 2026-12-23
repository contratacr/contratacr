// Node asks for «with {type:'json'}» where the bundler does not. Import it before the modules of src.
import {registerHooks} from 'node:module';
registerHooks({resolve(spec,ctx,next){const r=next(spec,ctx);return r.url.endsWith('.json')?{...r,importAttributes:{type:'json'}}:r;}});
