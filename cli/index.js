import Node from '../src';

export default async () => {
    const prompt = {
        type: 'input',
        name: 'name',
        message: 'What is your name?'
    }

    const response = await Node(prompt);

    return response;
}