// @ai: Don't include ClipboardPrompt (commented out) as it is not used in this project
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
// const enquirer = new Enquirer();
// enquirer.register('clipboard', ClipboardPrompt);
