import {useConsoleQuery} from './consoleQuery';
export type ConsoleNotification={id:string;ruleName:string;severity:string;createdAt:string;read:boolean};
export type ConsoleNotifications={events:ConsoleNotification[];unread:number;window:number};
export function useConsoleNotifications(enabled:boolean){return useConsoleQuery<ConsoleNotifications>(enabled?'/api/observability/notifications':null,30000);}
export type ConsoleNotificationQuery=ReturnType<typeof useConsoleNotifications>;
