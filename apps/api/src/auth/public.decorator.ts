import { SetMetadata } from '@nestjs/common';

export const PUBLIC_ROUTE = Symbol('PUBLIC_ROUTE');
/** Explicit opt-out for endpoints that carry no personal data. */
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);
