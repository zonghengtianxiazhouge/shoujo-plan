import {writeFileSync} from "node:fs";
import Ajv from "ajv";
import standalone from "ajv/dist/standalone/index.js";
import {schema} from "./wire.ts";
const ajv=new Ajv({strict:true,allErrors:false,ownProperties:true,code:{source:true}});
writeFileSync(new URL("./validator.generated.cjs",import.meta.url),standalone(ajv,ajv.compile(schema)));
