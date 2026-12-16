import type { RelightModule } from "./relight.ts";
import { relightStreet } from "./relight-street.ts";
import { relightHomes } from "./relight-homes.ts";
import { relightSchoolInside } from "./relight-school-inside.ts";
import { relightVenueInside } from "./relight-venue-inside.ts";
import { relightOpenAir } from "./relight-open-air.ts";
export const relightModules: readonly RelightModule[] = [relightStreet, relightHomes, relightSchoolInside, relightVenueInside, relightOpenAir];
