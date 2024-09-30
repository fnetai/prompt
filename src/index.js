import Enquirer from 'enquirer';

const { prompt, Prompt } = Enquirer;

// // Custom Prompt Class for handling clipboard content
// class ClipboardPrompt extends Prompt {
//     constructor(options) {
//         super(options);
//         this.message = options.message;
//     }

//     async run() {
//         // Dynamically import clipboardy module
//         const clipboardy = await import('clipboardy');
//         const clipboardContent = clipboardy.readSync(); // Read content from clipboard

//         // Ask user for confirmation to use clipboard content
//         const confirm = await this.confirm(`${this.message} [ Do you want to use the clipboard content? ]`);
//         if (confirm) {
//             this.emit('submit', clipboardContent);
//             return clipboardContent;
//         } else {
//             this.emit('submit', null);
//             return null;
//         }
//     }

//     // Simple confirmation dialog
//     async confirm(message) {
//         const { confirm } = await prompt({
//             type: 'confirm',
//             name: 'confirm',
//             message: message
//         });

//         return confirm;
//     }
// }

// Register the custom clipboard prompt type
const enquirer = new Enquirer();
// enquirer.register('clipboard', ClipboardPrompt);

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
