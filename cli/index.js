import Node from '../src';
// import { exec } from 'node:child_process';

export default async () => {

    // return new Promise((resolve, reject) => {
    //     exec('pbpaste -pboard finder', (error, stdout, stderr) => {
    //         if (error) {
    //             console.error(`exec error: ${error}`);
    //             reject(error);
    //             return;
    //         }
    //         console.log(`Clipboard: ${stdout}`);
    //         resolve(stdout);
    //     });
    // });

    let response = await Node({
        type: 'clipboard',
        name: 'files',
        message: 'Reference files?'
    });

    console.log(response);

    // response = await Node({
    //     // type: 'input',
    //     // name: 'abcd',
    //     message: 'What is your name?'
    // });

    // console.log(response);

    // response = await Node([{
    //     type: 'input',
    //     name: 'abcd',
    //     message: 'What is your name?'
    // }]);
    // console.log(response);


    // response = await Node([{
    //     // type: 'input',
    //     // name: 'abcd',
    //     message: 'What is your name?'
    // }]);
    // console.log(response);

    // response = await Node([{
    //     type: 'password',
    //     // name: 'abcd',
    //     message: 'What is your name?'
    // }]);
    // console.log(response);


    // response = await Node([{
    //     type:"autocomplete",
    //     name: 'flavor',
    //     message: 'Pick your favorite flavor',
    //     limit: 10,
    //     initial: 2,
    //     choices: [
    //         'Almond',
    //         'Apple',
    //         'Banana',
    //         'Blackberry',
    //         'Blueberry',
    //         'Cherry',
    //         'Chocolate',
    //         'Cinnamon',
    //         'Coconut',
    //         'Cranberry',
    //         'Grape',
    //         'Nougat',
    //         'Orange',
    //         'Pear',
    //         'Pineapple',
    //         'Raspberry',
    //         'Strawberry',
    //         'Vanilla',
    //         'Watermelon',
    //         'Wintergreen'
    //     ]
    // }]);

    // console.log(response);
}