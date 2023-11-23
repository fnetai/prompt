import { prompt } from 'enquirer';

export default async (args) => {
    if (Array.isArray(args)) {
        // If args is an array, iterate through each item and update with a name using an index postfix
        args = args.map((item, index) => {
            if (typeof item === 'object' && item !== null) {
                // Assign default 'input' type if 'type' is missing
                item.type = item.type || 'input';
                // Use 'user_input' followed by the index if 'name' is missing
                item.name = item.name || `user_input_${index}`;
            }
            return item;
        });
    } else if (typeof args === 'object' && args !== null) {
        // If args is an object, directly check and assign defaults without index
        args.type = args.type || 'input';
        args.name = args.name || 'user_input'; // Use just 'user_input' for a single object
    }
    return await prompt(args);    
}