import type {Schema} from '../../data/resource';

export const handler: Schema["generateQuest"]["functionHandler"] = async (event) => {
    const {message} = event.arguments;
    return `dummy: ${message ?? "hello"}`;
}