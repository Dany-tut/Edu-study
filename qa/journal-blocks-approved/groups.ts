export const useAttendance = () => ({ saveLesson: async (...args: unknown[]) => {
 const qa = (window as any).__qa
 qa.calls.push({group:args[0],date:args[1],marks:args[2],title:args[3],event:args[4],source:args[6]})
 if (qa.defer) await new Promise<void>(resolve => { qa.resolve = resolve })
 if (qa.fail) throw new Error('Fixture failure')
}})
