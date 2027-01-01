export type Intent = {id:string, day:string, from:string, to:string, time:string, seat:string, currency:string, fare:number, mode:string};
export type Payment = {intent:Intent, status:'settled'|'declined',charges:number,receipt:string|null,at:number};
export type Ticket = {intent:Intent,status:'issued'|'none',issued:number,receipt?:string,number?:string,at?:number};
export type Result = {payment:Payment|null,ticket:Ticket|null,state:'confirmed'|'declined'|'paid'|'unknown'|'conflict'};
export type Providers = {payment:(intent:Intent)=>Promise<Payment|null>,ticket:(intent:Intent)=>Promise<Ticket|null>};
export type Read = (name:'payment'|'ticket')=>Promise<{status:string}>;
export declare function recover(intent:Intent, providers:Providers, run?:(read:Read)=>Promise<unknown>, timeout?:number):Promise<Result>;
export declare function evaluate(intent:Intent,payment:Payment|null,ticket:Ticket|null):Result['state'];
export declare function newIntent(day:string,seat:string,mode:string):Intent;
