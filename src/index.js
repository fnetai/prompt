import Enquirer from 'enquirer';

const { prompt } = Enquirer;

// Function to handle prompt arguments and execute prompt
export default async (args) => {

    if (Array.isArray(args)) {
        // Iterate through each item and update with defaults if necessary
        args = args.map((item, index) => {
            if (typeof item === 'object' && item !== null) {
                item.type = item.type || 'input';
                item.name = item.name || `user_input_${index}`;
            }
            return item;
        });
    } else if (typeof args === 'object' && args !== null) {
        // Check and assign defaults for a single object
        args.type = args.type || 'input';
        args.name = args.name || 'user_input';
    }

    // Execute the prompt with the provided arguments
    return await prompt(args);
};
